import { supabase, API_BASE_URL } from '../lib/supabase';
import type {
  ArchivoEntidadEnum,
  LessonAttachmentCategory,
  LessonAttachmentInput,
} from '../types/database';
import { getMediaBlob, storeMediaBlob } from './indexedDbService';
import { requireSupabaseAuthUid } from './openLmsApi';

/**
 * Caché en memoria (Map<string, string>) de Blob URLs generados desde PostgreSQL BYTEA / IndexedDB
 * + deduplicación de promesas en vuelo para evitar peticiones duplicadas en paralelo.
 */
const blobUrlCache = new Map<string, string>();
const inFlightBlobRequests = new Map<string, Promise<string | null>>();

/**
 * Lectura síncrona de Blob URL ya resuelto en memoria (0 ms en re-renders / navegación SPA).
 */
export function getCachedBinaryBlobUrl(key?: string | null): string | null {
  if (!key) return null;
  return blobUrlCache.get(key) || null;
}

const IMAGE_FILE_EXTENSIONS = new Set([
  'png',
  'jpg',
  'jpeg',
  'webp',
  'gif',
  'avif',
  'bmp',
  'svg',
  'ico',
  'tif',
  'tiff',
  'heic',
  'heif',
]);

/**
 * Valida de forma universal si un File es una imagen (PNG, JPG, JPEG, WEBP, GIF, AVIF, BMP, etc.)
 * comprobando `file.type.startsWith('image/')` y con respaldo por extensión cuando el navegador
 * omite el MIME type.
 */
export function isSupportedImageFile(file: File): boolean {
  if (!file) return false;
  if (typeof file.type === 'string' && file.type.toLowerCase().startsWith('image/')) {
    return true;
  }
  const ext = file.name.includes('.')
    ? file.name.substring(file.name.lastIndexOf('.') + 1).toLowerCase()
    : '';
  return IMAGE_FILE_EXTENSIONS.has(ext);
}

/**
 * Compresión automática de imágenes en cliente usando <canvas> antes de persistir en BYTEA:
 * - Ancho máximo: 1280px (512px para avatares)
 * - Formato preferido: image/webp (fallback automático a image/jpeg)
 * - Calidad inicial 0.82 con ajuste adaptativo para mantener el peso objetivo < 250 KB.
 */
export async function compressImageForBytea(
  file: File,
  options?: { maxWidth?: number; quality?: number; targetMaxBytes?: number }
): Promise<File> {
  if (
    typeof window === 'undefined' ||
    typeof document === 'undefined' ||
    !isSupportedImageFile(file) ||
    file.type === 'image/svg+xml' ||
    file.type === 'image/gif'
  ) {
    return file;
  }

  const maxWidth = options?.maxWidth ?? 1280;
  const initialQuality = options?.quality ?? 0.82;
  const targetMaxBytes = options?.targetMaxBytes ?? 250 * 1024;

  try {
    const objectUrl = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = objectUrl;
    }).finally(() => {
      URL.revokeObjectURL(objectUrl);
    });

    const scale = img.naturalWidth > maxWidth ? maxWidth / img.naturalWidth : 1;
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, width, height);

    const canvasToBlob = (mime: string, q: number): Promise<Blob | null> =>
      new Promise((resolve) => canvas.toBlob((b) => resolve(b), mime, q));

    // Intentar WebP primero; si el navegador devuelve PNG o null, usar JPEG
    let preferredMime = 'image/webp';
    let bestBlob = await canvasToBlob(preferredMime, initialQuality);
    if (!bestBlob || bestBlob.type !== 'image/webp') {
      preferredMime = 'image/jpeg';
      bestBlob = await canvasToBlob(preferredMime, initialQuality);
    }

    if (!bestBlob) return file;

    // Reducir calidad suavemente solo si supera 250 KB
    const fallbackQualities = [0.72, 0.62, 0.52];
    for (const q of fallbackQualities) {
      if (bestBlob.size <= targetMaxBytes) break;
      const smaller = await canvasToBlob(preferredMime, q);
      if (smaller && smaller.size < bestBlob.size) {
        bestBlob = smaller;
      }
    }

    // Si la compresión no redujo tamaño respecto al archivo original compacto, conservar el original
    if (bestBlob.size >= file.size && file.size <= targetMaxBytes) {
      return file;
    }

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'image';
    const nextExt = preferredMime === 'image/webp' ? '.webp' : '.jpg';
    return new File([bestBlob], `${baseName}${nextExt}`, {
      type: preferredMime,
      lastModified: Date.now(),
    });
  } catch (err) {
    console.warn('[hybridFileService] Compresión de imagen omitida, usando original:', err);
    return file;
  }
}

/**
 * Circuit breaker en memoria para el backend Java opcional (localhost:8080).
 * Si falla o supera 800 ms, evita reintentar durante 5 minutos para no frenar el frontend.
 */
const JAVA_BACKEND_TIMEOUT_MS = 800;
const JAVA_CIRCUIT_COOLDOWN_MS = 5 * 60 * 1000;
let javaBackendDownUntil = 0;

function isJavaBackendAvailable(): boolean {
  if (!API_BASE_URL) return false;
  return Date.now() >= javaBackendDownUntil;
}

function tripJavaBackendCircuit(): void {
  javaBackendDownUntil = Date.now() + JAVA_CIRCUIT_COOLDOWN_MS;
}

/**
 * Convierte un ArrayBuffer / Uint8Array a formato hexadecimal de PostgreSQL BYTEA ('\x...')
 */
export function uint8ArrayToByteaHex(bytes: Uint8Array): string {
  const hexParts: string[] = new Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) {
    hexParts[i] = bytes[i].toString(16).padStart(2, '0');
  }
  return '\\x' + hexParts.join('');
}

/**
 * Convierte una cadena hexadecimal de PostgreSQL BYTEA ('\x...') o Base64 a Uint8Array
 */
export function byteaToUint8Array(datosBinarios: string | Uint8Array): Uint8Array {
  if (datosBinarios instanceof Uint8Array) {
    return datosBinarios;
  }
  if (typeof datosBinarios !== 'string') {
    return new Uint8Array(0);
  }
  const clean = datosBinarios.startsWith('\\x')
    ? datosBinarios.slice(2)
    : datosBinarios.startsWith('0x')
    ? datosBinarios.slice(2)
    : null;

  if (clean !== null) {
    const len = clean.length / 2;
    const out = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      out[i] = parseInt(clean.substring(i * 2, i * 2 + 2), 16);
    }
    return out;
  }

  // Fallback si viene en Base64
  try {
    const binaryString = atob(datosBinarios);
    const out = new Uint8Array(binaryString.length);
    for (let i = 0; i < binaryString.length; i++) {
      out[i] = binaryString.charCodeAt(i);
    }
    return out;
  } catch {
    return new Uint8Array(0);
  }
}

export interface UploadHybridFileParams {
  file: File;
  usuarioId: string;
  titulo: string;
  descripcion?: string;
  tipo?: 'imagen' | 'presentacion' | 'documento' | 'video';
  tipoEntidad: ArchivoEntidadEnum;
  onProgress?: (percent: number) => void;
}

export interface UploadHybridFileResult {
  archivoId: string;
  nombreUnico: string;
  urlRelativa: string;
  blobUrl: string;
  mimeType: string;
  tamanoBytes: number;
}

/**
 * Sube un archivo de forma híbrida:
 * 1) Intenta enviar multipart/form-data al endpoint Java (/subir-archivo) si está activo.
 * 2) Si el servidor Java local no responde, ejecuta directamente la transacción atómica RPC
 *    public.guardar_archivo_binario_atomico en Supabase PostgreSQL 16 con formato BYTEA ('\x...').
 * 3) Registra el Blob URL en la caché en memoria para previsualización instantánea.
 */
export async function uploadHybridBinaryFile(
  params: UploadHybridFileParams
): Promise<UploadHybridFileResult> {
  const {
    file: originalFile,
    usuarioId,
    titulo,
    descripcion = '',
    tipo = isSupportedImageFile(originalFile)
      ? 'imagen'
      : originalFile.type.startsWith('video/')
      ? 'video'
      : 'presentacion',
    tipoEntidad,
    onProgress,
  } = params;

  if (tipo === 'imagen' && !isSupportedImageFile(originalFile)) {
    throw new Error(
      'El archivo seleccionado no es una imagen válida. Formatos admitidos: PNG, JPG, JPEG, WEBP, GIF, AVIF y BMP.'
    );
  }

  onProgress?.(10);

  // Compresión automática de imágenes en cliente (<canvas> WebP/JPEG, <= 1280px, < 250 KB)
  const file =
    tipo === 'imagen' || isSupportedImageFile(originalFile)
      ? await compressImageForBytea(originalFile, {
          maxWidth: tipoEntidad === 'avatar' ? 512 : 1280,
          quality: 0.82,
          targetMaxBytes: 250 * 1024,
        })
      : originalFile;

  onProgress?.(20);

  const ext = file.name.includes('.')
    ? file.name.substring(file.name.lastIndexOf('.')).toLowerCase()
    : '.bin';
  const uuid = crypto.randomUUID();
  const nombreUnico = `${uuid}${ext}`;
  const urlRelativa = `uploads/${nombreUnico}`;
  const mimeType = inferAttachmentMimeType(file.name, file.type);

  // Intentamos primero mediante el Backend Java (/subir-archivo) solo si el circuit breaker está cerrado (máx 800 ms)
  if (isJavaBackendAvailable()) {
    try {
      const formData = new FormData();
      formData.append('archivo_imagen', file);
      formData.append('usuario_id', usuarioId);
      formData.append('titulo', titulo || file.name);
      formData.append('descripcion', descripcion);
      formData.append('tipo', tipo);
      formData.append('tipo_entidad', tipoEntidad);

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), JAVA_BACKEND_TIMEOUT_MS);

      const javaBase = API_BASE_URL.replace(/\/api\/v1\/?$/, '');
      const res = await fetch(`${javaBase}/subir-archivo`, {
        method: 'POST',
        body: formData,
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (res.ok) {
        onProgress?.(100);
        const data = await res.json();
        const localBlobUrl = URL.createObjectURL(file);
        if (data.id || data.archivo_id) {
          const id = data.id || data.archivo_id;
          blobUrlCache.set(id, localBlobUrl);
          blobUrlCache.set(data.nombre_unico || nombreUnico, localBlobUrl);
          storeMediaBlob(id, file).catch(() => {});
          return {
            archivoId: id,
            nombreUnico: data.nombre_unico || nombreUnico,
            urlRelativa: data.url_relativa || urlRelativa,
            blobUrl: localBlobUrl,
            mimeType,
            tamanoBytes: file.size,
          };
        }
      } else {
        tripJavaBackendCircuit();
      }
    } catch {
      tripJavaBackendCircuit();
      // Fallback inmediato a la función RPC atómica directa en Supabase PostgreSQL 16
    }
  }

  onProgress?.(45);
  const arrayBuffer = await file.arrayBuffer();
  const uint8 = new Uint8Array(arrayBuffer);
  const byteaHex = uint8ArrayToByteaHex(uint8);

  onProgress?.(70);

  let archivoId = '';
  const localBlobUrl = URL.createObjectURL(file);

  const { data, error } = await supabase.rpc('guardar_archivo_binario_atomico', {
    p_usuario_id: usuarioId,
    p_titulo: titulo || file.name,
    p_descripcion: descripcion,
    p_tipo: tipo,
    p_tipo_entidad: tipoEntidad,
    p_nombre_original: file.name,
    p_nombre_unico: nombreUnico,
    p_url_relativa: urlRelativa,
    p_en_disco_local: true,
    p_datos_binarios: byteaHex,
    p_mime_type: mimeType,
  });

  if (error) {
    console.warn('[hybridFileService] Error en guardar_archivo_binario_atomico:', error.message);
    throw new Error(
      `No se pudo guardar el archivo binario en PostgreSQL: ${error.message}`
    );
  } else {
    // Extraer el id devuelto por guardar_archivo_binario_atomico
    if (typeof data === 'string') {
      archivoId = data;
    } else if (Array.isArray(data) && data.length > 0) {
      archivoId = data[0].id || data[0].archivo_id || data[0].guardar_archivo_binario_atomico || '';
    } else if (data && typeof data === 'object') {
      const obj = data as Record<string, unknown>;
      archivoId = String(obj.id || obj.archivo_id || obj.guardar_archivo_binario_atomico || '');
    }

    // Si la RPC devolvió otro formato, buscamos por nombre_unico
    if (!archivoId) {
      const { data: row } = await supabase
        .from('archivos')
        .select('id')
        .eq('nombre_unico', nombreUnico)
        .maybeSingle();
      if (row?.id) archivoId = row.id;
    }
  }

  onProgress?.(100);

  if (archivoId) {
    blobUrlCache.set(archivoId, localBlobUrl);
    storeMediaBlob(archivoId, file).catch(() => {});
  }
  blobUrlCache.set(nombreUnico, localBlobUrl);
  storeMediaBlob(nombreUnico, file).catch(() => {});

  return {
    archivoId,
    nombreUnico,
    urlRelativa: archivoId ? `/descargar-archivo?id=${archivoId}` : urlRelativa,
    blobUrl: localBlobUrl,
    mimeType,
    tamanoBytes: file.size,
  };
}

/**
 * Sube un video o presentación pesada EXCLUSIVAMENTE a Supabase Storage (bucket 'course-media')
 * devolviendo una URL ligera HTTP que soporta Range Requests para streaming instantáneo.
 * NUNCA almacena Base64 (data:) ni videos multi-MB dentro de columnas SQL de PostgreSQL.
 */
export async function uploadCourseMediaWithSignedUrl(params: {
  file: File;
  usuarioId: string;
  courseId?: string;
  tipoEntidad: ArchivoEntidadEnum;
  onProgress?: (percent: number) => void;
}): Promise<{ contentUrl: string; archivoId: string | null; blobUrl?: string }> {
  const { file, courseId = 'general', onProgress } = params;
  onProgress?.(10);

  const safeCourseId = courseId.replace(/[^a-zA-Z0-9_-]/g, '') || 'general';
  const ext = file.name.includes('.')
    ? file.name.substring(file.name.lastIndexOf('.')).toLowerCase()
    : file.type.startsWith('video/')
    ? '.mp4'
    : '.pdf';
  const storagePath = `${safeCourseId}/${crypto.randomUUID()}${ext}`;
  const contentType = file.type || (ext === '.mp4' ? 'video/mp4' : 'application/octet-stream');

  onProgress?.(25);
  const { data: directUp, error: directErr } = await supabase.storage
    .from('course-media')
    .upload(storagePath, file, {
      cacheControl: '31536000',
      upsert: true,
      contentType,
    });

  if (!directErr && directUp) {
    onProgress?.(90);
    const { data: publicData } = supabase.storage
      .from('course-media')
      .getPublicUrl(storagePath);
    onProgress?.(100);
    return {
      contentUrl: publicData.publicUrl,
      archivoId: null,
    };
  }

  // Segundo intento vía URL prefirmada de Supabase Storage
  const { data: signedUpload, error: signErr } = await supabase.storage
    .from('course-media')
    .createSignedUploadUrl(storagePath);

  if (!signErr && signedUpload?.token) {
    onProgress?.(55);
    const { error: upErr } = await supabase.storage
      .from('course-media')
      .uploadToSignedUrl(storagePath, signedUpload.token, file, {
        contentType,
      });

    if (!upErr) {
      onProgress?.(90);
      const { data: publicData } = supabase.storage
        .from('course-media')
        .getPublicUrl(storagePath);
      onProgress?.(100);
      return {
        contentUrl: publicData.publicUrl,
        archivoId: null,
      };
    }
  }

  const storageReason = directErr?.message || signErr?.message || 'Error en Supabase Storage';
  throw new Error(
    `No se pudo subir el archivo multimedia al bucket 'course-media' de Supabase Storage (${storageReason}). Verifica que ejecutaste supabase_global_speed_fix.sql y que tu sesión esté activa.`
  );
}

/**
 * Formatea un peso en bytes a formato legible (ej. "2.4 MB", "420 KB").
 */
export function formatFileSizeBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / Math.pow(1024, idx);
  return `${value >= 10 || idx === 0 ? Math.round(value) : value.toFixed(1)} ${units[idx]}`;
}

/**
 * Sanitiza un nombre de archivo para rutas seguras de Supabase Storage.
 */
export function sanitizeStorageFileName(fileName: string): string {
  const normalized = fileName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
  return (normalized || 'archivo').slice(0, 120);
}

/**
 * Detecta la categoría funcional de un archivo adjunto según su extensión y MIME.
 */
export function detectAttachmentCategory(
  fileName: string,
  mimeType = ''
): LessonAttachmentCategory {
  const ext = fileName.includes('.')
    ? fileName.substring(fileName.lastIndexOf('.') + 1).toLowerCase()
    : '';
  const mime = mimeType.toLowerCase();

  if (mime.startsWith('video/') || ['mp4', 'webm', 'ogg', 'ogv', 'mov'].includes(ext)) {
    return 'video';
  }
  if (mime === 'application/pdf' || ext === 'pdf') {
    return 'pdf';
  }
  if (
    mime.includes('presentation') ||
    mime.includes('powerpoint') ||
    ['ppt', 'pptx', 'key'].includes(ext)
  ) {
    return 'presentation';
  }
  if (
    mime.includes('wordprocessingml') ||
    mime === 'application/msword' ||
    ['doc', 'docx', 'rtf', 'odt', 'txt', 'md'].includes(ext)
  ) {
    return 'document';
  }
  if (
    mime.includes('spreadsheetml') ||
    mime === 'application/vnd.ms-excel' ||
    mime === 'text/csv' ||
    ['xls', 'xlsx', 'csv', 'ods'].includes(ext)
  ) {
    return 'spreadsheet';
  }
  if (
    mime.includes('zip') ||
    mime.includes('rar') ||
    mime.includes('7z') ||
    ['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)
  ) {
    return 'archive';
  }
  if (mime.startsWith('image/') || IMAGE_FILE_EXTENSIONS.has(ext)) {
    return 'image';
  }
  return 'other';
}

function inferAttachmentMimeType(fileName: string, rawMime = ''): string {
  if (rawMime && rawMime.trim().length > 0) return rawMime.trim();
  const ext = fileName.includes('.')
    ? fileName.substring(fileName.lastIndexOf('.') + 1).toLowerCase()
    : '';
  const map: Record<string, string> = {
    mp4: 'video/mp4',
    webm: 'video/webm',
    mov: 'video/quicktime',
    pdf: 'application/pdf',
    ppt: 'application/vnd.ms-powerpoint',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xls: 'application/vnd.ms-excel',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    csv: 'text/csv',
    zip: 'application/zip',
    rar: 'application/vnd.rar',
    '7z': 'application/x-7z-compressed',
    txt: 'text/plain',
    md: 'text/markdown',
    json: 'application/json',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
    gif: 'image/gif',
    avif: 'image/avif',
    bmp: 'image/bmp',
    svg: 'image/svg+xml',
    ico: 'image/x-icon',
    tif: 'image/tiff',
    tiff: 'image/tiff',
  };
  return map[ext] || 'application/octet-stream';
}

/**
 * Sube un archivo adjunto de cualquier formato permitido (Video, PDF, PPT, Word, Excel, ZIP, Imagen)
 * directamente al bucket 'course-media' de Supabase Storage.
 * CERO Base64 en PostgreSQL · Requiere JWT activo verificado por requireSupabaseAuthUid().
 */
export async function uploadLessonAttachmentToStorage(
  file: File,
  courseId: string,
  lessonId: string,
  onProgress?: (pct: number) => void
): Promise<LessonAttachmentInput> {
  await requireSupabaseAuthUid();
  onProgress?.(10);

  const safeCourseId = (courseId || 'general').replace(/[^a-zA-Z0-9_-]/g, '') || 'general';
  const safeLessonId = (lessonId || 'draft').replace(/[^a-zA-Z0-9_-]/g, '') || 'draft';
  const sanitizedName = sanitizeStorageFileName(file.name);
  const storagePath = `attachments/${safeCourseId}/${safeLessonId}/${crypto.randomUUID()}_${sanitizedName}`;
  const mimeType = inferAttachmentMimeType(file.name, file.type);
  const fileCategory = detectAttachmentCategory(file.name, mimeType);

  onProgress?.(30);
  const { data: directUp, error: directErr } = await supabase.storage
    .from('course-media')
    .upload(storagePath, file, {
      cacheControl: '31536000',
      upsert: true,
      contentType: mimeType,
    });

  if (!directErr && directUp) {
    onProgress?.(90);
    const { data: publicData } = supabase.storage
      .from('course-media')
      .getPublicUrl(storagePath);
    onProgress?.(100);
    return {
      file_name: file.name,
      file_url: publicData.publicUrl,
      storage_path: storagePath,
      mime_type: mimeType,
      file_category: fileCategory,
      file_size_bytes: file.size,
    };
  }

  // Fallback universal para imágenes modernas o poco comunes (ej. AVIF, BMP) si el bucket restringe su MIME
  if (
    directErr &&
    isSupportedImageFile(file) &&
    /mime|not supported/i.test(directErr.message || '')
  ) {
    const converted = await compressImageForBytea(file, {
      maxWidth: 1920,
      quality: 0.88,
      targetMaxBytes: 1024 * 1024,
    });
    const convertedMime = inferAttachmentMimeType(converted.name, converted.type);
    const convertedPath = `attachments/${safeCourseId}/${safeLessonId}/${crypto.randomUUID()}_${sanitizeStorageFileName(
      converted.name
    )}`;
    const { data: convUp, error: convErr } = await supabase.storage
      .from('course-media')
      .upload(convertedPath, converted, {
        cacheControl: '31536000',
        upsert: true,
        contentType: convertedMime,
      });

    if (!convErr && convUp) {
      onProgress?.(90);
      const { data: publicData } = supabase.storage
        .from('course-media')
        .getPublicUrl(convertedPath);
      onProgress?.(100);
      return {
        file_name: file.name,
        file_url: publicData.publicUrl,
        storage_path: convertedPath,
        mime_type: convertedMime,
        file_category: 'image',
        file_size_bytes: converted.size,
      };
    }
  }

  // Segundo intento mediante URL prefirmada
  const { data: signedUpload, error: signErr } = await supabase.storage
    .from('course-media')
    .createSignedUploadUrl(storagePath);

  if (!signErr && signedUpload?.token) {
    onProgress?.(60);
    const { error: upErr } = await supabase.storage
      .from('course-media')
      .uploadToSignedUrl(storagePath, signedUpload.token, file, {
        contentType: mimeType,
      });

    if (!upErr) {
      onProgress?.(90);
      const { data: publicData } = supabase.storage
        .from('course-media')
        .getPublicUrl(storagePath);
      onProgress?.(100);
      return {
        file_name: file.name,
        file_url: publicData.publicUrl,
        storage_path: storagePath,
        mime_type: mimeType,
        file_category: fileCategory,
        file_size_bytes: file.size,
      };
    }
  }

  const reason = directErr?.message || signErr?.message || 'Error en Supabase Storage';
  throw new Error(
    `No se pudo subir "${file.name}" a Supabase Storage (${reason}). Ejecuta supabase_lesson_attachments.sql si el formato aún no está habilitado.`
  );
}

/**
 * Elimina un archivo físico del bucket 'course-media' en Supabase Storage.
 */
export async function deleteStorageFile(storagePath: string): Promise<void> {
  if (!storagePath || !storagePath.trim()) return;
  await requireSupabaseAuthUid();
  const { error } = await supabase.storage
    .from('course-media')
    .remove([storagePath.trim()]);

  if (error) {
    console.warn('[hybridFileService] No se pudo eliminar objeto en Storage:', error.message);
  }
}

/**
 * Obtiene y decodifica un archivo binario desde la caché en memoria, IndexedDB,
 * o invocando la función RPC `obtener_archivo_binario` en Supabase PostgreSQL 16.
 */
export async function resolveBinaryBlobUrl(params: {
  archivoId?: string | null;
  nombreUnico?: string | null;
  fallbackUrl?: string | null;
}): Promise<string | null> {
  const { archivoId, nombreUnico, fallbackUrl } = params;

  if (!archivoId && !nombreUnico) {
    return fallbackUrl || null;
  }

  const cacheKey = archivoId || nombreUnico || '';
  if (cacheKey && blobUrlCache.has(cacheKey)) {
    return blobUrlCache.get(cacheKey)!;
  }

  // Deduplicación de descargas en vuelo para el mismo archivoId / nombreUnico
  if (cacheKey && inFlightBlobRequests.has(cacheKey)) {
    return inFlightBlobRequests.get(cacheKey)!;
  }

  const resolverPromise = (async (): Promise<string | null> => {
    // 1) Verificar primero en IndexedDB (0 ms tras F5 sin transferir BYTEA desde Supabase)
    if (cacheKey) {
      const idbBlob = await getMediaBlob(cacheKey);
      if (idbBlob) {
        const idbUrl = URL.createObjectURL(idbBlob);
        blobUrlCache.set(cacheKey, idbUrl);
        return idbUrl;
      }
    }

    // 2) Verificar en localStorage (imágenes pequeñas)
    if (cacheKey) {
      try {
        const stored = localStorage.getItem(`openlms_file_${cacheKey}`);
        if (stored) {
          blobUrlCache.set(cacheKey, stored);
          return stored;
        }
      } catch {
        // ignorar error de acceso a storage
      }
    }

    if (fallbackUrl && (fallbackUrl.startsWith('blob:') || fallbackUrl.startsWith('data:'))) {
      return fallbackUrl;
    }

    // 3) Consultar función RPC obtener_archivo_binario en Supabase PostgreSQL y persistir Blob en IndexedDB
    try {
      const { data, error } = await supabase.rpc('obtener_archivo_binario', {
        p_archivo_id: archivoId || null,
        p_nombre_unico: nombreUnico || null,
      });

      if (!error && data) {
        const row = Array.isArray(data) ? data[0] : data;
        if (row && row.datos_binarios) {
          const bytes = byteaToUint8Array(row.datos_binarios);
          if (bytes.length > 0) {
            const mimeType = row.mime_type || 'application/octet-stream';
            const blob = new Blob([bytes], { type: mimeType });
            const blobUrl = URL.createObjectURL(blob);
            const keysToPersist = Array.from(
              new Set(
                [archivoId, nombreUnico, row.archivo_id, row.nombre_unico].filter(
                  (k): k is string => typeof k === 'string' && k.length > 0
                )
              )
            );
            for (const k of keysToPersist) {
              blobUrlCache.set(k, blobUrl);
              storeMediaBlob(k, blob).catch(() => {});
            }
            return blobUrl;
          }
        }
      }
    } catch (err) {
      console.warn('No se pudo recuperar binario por RPC:', err);
    }

    if (
      fallbackUrl &&
      /^https?:\/\//i.test(fallbackUrl) &&
      !fallbackUrl.includes('/descargar-archivo') &&
      !fallbackUrl.includes('localhost:8080')
    ) {
      return fallbackUrl;
    }

    return fallbackUrl || null;
  })();

  if (cacheKey) {
    inFlightBlobRequests.set(cacheKey, resolverPromise);
    resolverPromise.finally(() => {
      inFlightBlobRequests.delete(cacheKey);
    });
  }

  return resolverPromise;
}

/**
 * Resuelve la URL reproducible de video para una lección con fallback automático garantizado
 */
export async function resolveLessonVideoUrl(lesson: {
  content_url?: string | null;
  recurso_archivo_id?: string | null;
}): Promise<string> {
  const DEFAULT_FALLBACK =
    'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4';

  const contentUrl = (lesson.content_url || '').trim();
  const archivoId =
    lesson.recurso_archivo_id ||
    (contentUrl.includes('/descargar-archivo?id=')
      ? contentUrl.split('/descargar-archivo?id=')[1]?.split('&')[0]
      : null);

  // 1) Si es un enlace de YouTube o Vimeo, retornarlo tal cual para su inserción oficial
  if (getStreamingEmbedUrl(contentUrl)) {
    return contentUrl;
  }

  // 2) Si tenemos archivoId o referencia en DB/IndexedDB, resolver el Blob local
  if (archivoId) {
    const resolvedBlob = await resolveBinaryBlobUrl({ archivoId, fallbackUrl: contentUrl });
    if (resolvedBlob && (resolvedBlob.startsWith('blob:') || resolvedBlob.startsWith('data:'))) {
      return resolvedBlob;
    }
    if (resolvedBlob && /^https?:\/\//i.test(resolvedBlob) && !resolvedBlob.includes('/descargar-archivo')) {
      return resolvedBlob;
    }
  }

  // 3) Si contentUrl hace referencia a un medio local en IndexedDB (local://media/KEY)
  if (contentUrl.startsWith('local://media/')) {
    const key = contentUrl.replace('local://media/', '');
    const idbBlob = await getMediaBlob(key);
    if (idbBlob) {
      return URL.createObjectURL(idbBlob);
    }
  }

  // 4) Si contentUrl es un blob: o data: activo
  if (contentUrl.startsWith('blob:') || contentUrl.startsWith('data:')) {
    return contentUrl;
  }

  // 5) Si es una URL externa pública válida y no apunta a /descargar-archivo ni localhost
  if (contentUrl.startsWith('http://') || contentUrl.startsWith('https://')) {
    if (!contentUrl.includes('/descargar-archivo') && !contentUrl.includes('localhost:8080')) {
      return contentUrl;
    }
  }

  return DEFAULT_FALLBACK;
}

/**
 * Obtiene la lista de imágenes BYTEA asociadas a una lección (public.lesson_images + public.archivos)
 */
export async function fetchLessonImagesWithBlobs(
  lessonId: string
): Promise<Array<{ archivoId: string; caption: string; blobUrl: string; sortOrder: number }>> {
  const { data, error } = await supabase
    .from('lesson_images')
    .select('lesson_id, archivo_id, sort_order, caption')
    .eq('lesson_id', lessonId)
    .order('sort_order', { ascending: true });

  if (error || !data) return [];

  const resolved = await Promise.all(
    data.map(async (item) => {
      const blobUrl = await resolveBinaryBlobUrl({ archivoId: item.archivo_id });
      if (!blobUrl) return null;
      return {
        archivoId: item.archivo_id,
        caption: item.caption || '',
        blobUrl,
        sortOrder: item.sort_order ?? 0,
      };
    })
  );
  return resolved.filter(
    (r): r is { archivoId: string; caption: string; blobUrl: string; sortOrder: number } =>
      r !== null
  );
}

export interface StreamingEmbedInfo {
  type: 'youtube' | 'vimeo';
  embedUrl: string;
  originalUrl: string;
}

/**
 * Detecta si una URL corresponde a una plataforma de streaming externa (YouTube o Vimeo)
 * y la transforma en su formato embebible estándar (iframe).
 */
export function getStreamingEmbedUrl(url?: string | null): StreamingEmbedInfo | null {
  if (!url) return null;
  const cleanUrl = url.trim();

  // 1) YouTube: soporta youtu.be, youtube.com/watch?v=, youtube.com/embed/, shorts, etc.
  const ytMatch = cleanUrl.match(
    /(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|shorts\/|watch\?.+&v=))([\w-]{11})/i
  );
  if (ytMatch && ytMatch[1]) {
    return {
      type: 'youtube',
      embedUrl: `https://www.youtube.com/embed/${ytMatch[1]}?autoplay=0&rel=0&modestbranding=1`,
      originalUrl: cleanUrl,
    };
  }

  // 2) Vimeo: soporta vimeo.com/ID o player.vimeo.com/video/ID
  const vimeoMatch = cleanUrl.match(
    /(?:vimeo\.com\/(?:video\/)?|player\.vimeo\.com\/video\/)(\d+)/i
  );
  if (vimeoMatch && vimeoMatch[1]) {
    return {
      type: 'vimeo',
      embedUrl: `https://player.vimeo.com/video/${vimeoMatch[1]}?autoplay=0`,
      originalUrl: cleanUrl,
    };
  }

  return null;
}

