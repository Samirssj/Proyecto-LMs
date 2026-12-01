/**
 * Script idempotente de saneamiento y migración de archivos Base64 pesados (> 50 KB)
 * desde columnas SQL de PostgreSQL (lessons.content_url, lessons.image_urls,
 * courses.thumbnail_url, social_profiles.avatar_url) hacia Supabase Storage ('course-media').
 *
 * Uso:
 *   1) Ejecuta primero supabase_global_speed_fix.sql en Supabase SQL Editor
 *      (para garantizar que el bucket 'course-media' exista).
 *   2) Ejecuta con Service Role Key (recomendado para migrar todas las filas):
 *        $env:SUPABASE_SERVICE_ROLE_KEY="eyJ..."
 *        node scripts/migrate_base64_to_storage.mjs
 *      O con las credenciales del docente propietario del curso:
 *        $env:INSTRUCTOR_EMAIL="tu@correo.com"
 *        $env:INSTRUCTOR_PASSWORD="tu-password"
 *        node scripts/migrate_base64_to_storage.mjs
 *      También soporta --dry-run para solo auditar sin escribir.
 */

import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL =
  process.env.VITE_SUPABASE_URL ||
  process.env.SUPABASE_URL ||
  'https://fwcusczcthoyhvdhaypu.supabase.co';

const SUPABASE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  'sb_publishable_xJmJI_Ln2r30wx6_2wbmXw_bmsus9W7';

const DRY_RUN = process.argv.includes('--dry-run');
const MIN_BYTES_TO_MIGRATE = 50 * 1024; // 50 KB
const BUCKET = 'course-media';

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

function parseDataUri(dataUri) {
  const match = dataUri.match(/^data:([^;]+);base64,(.+)$/s);
  if (!match) return null;
  const mimeType = match[1].trim().toLowerCase();
  const base64Body = match[2];
  const buffer = Buffer.from(base64Body, 'base64');
  const extMap = {
    'video/mp4': '.mp4',
    'video/webm': '.webm',
    'video/ogg': '.ogv',
    'video/quicktime': '.mov',
    'application/pdf': '.pdf',
    'image/jpeg': '.jpg',
    'image/jpg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
  };
  const ext = extMap[mimeType] || '.bin';
  return { mimeType, buffer, ext };
}

async function uploadToCourseMedia(storagePath, buffer, mimeType) {
  const { error: upErr } = await supabase.storage
    .from(BUCKET)
    .upload(storagePath, buffer, {
      contentType: mimeType,
      cacheControl: '31536000',
      upsert: true,
    });

  if (upErr) {
    throw new Error(`Storage upload (${storagePath}): ${upErr.message}`);
  }

  const { data } = supabase.storage.from(BUCKET).getPublicUrl(storagePath);
  return data.publicUrl;
}

async function main() {
  console.log('=== OpenLMS · Auditoría y Migración de Base64 -> Supabase Storage ===');
  console.log(`URL: ${SUPABASE_URL} | Modo: ${DRY_RUN ? 'DRY-RUN (solo lectura)' : 'MIGRACIÓN REAL'}`);

  if (!process.env.SUPABASE_SERVICE_ROLE_KEY && process.env.INSTRUCTOR_EMAIL && process.env.INSTRUCTOR_PASSWORD) {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: process.env.INSTRUCTOR_EMAIL,
      password: process.env.INSTRUCTOR_PASSWORD,
    });
    if (error || !data.user) {
      throw new Error(`No se pudo autenticar como docente: ${error?.message || 'sin sesión'}`);
    }
    console.log(`Autenticado como docente: ${data.user.email} (${data.user.id})`);
  }

  // 1) Auditar lessons.content_url y lessons.image_urls
  const { data: lessons, error: lErr } = await supabase
    .from('lessons')
    .select('id, section_id, title, lesson_type, content_url, image_urls');
  if (lErr) throw new Error(`Error leyendo public.lessons: ${lErr.message}`);

  const findings = [];
  for (const l of lessons || []) {
    if (typeof l.content_url === 'string' && l.content_url.startsWith('data:')) {
      const bytes = Buffer.byteLength(l.content_url, 'utf8');
      if (bytes > MIN_BYTES_TO_MIGRATE) {
        findings.push({
          table: 'public.lessons',
          column: 'content_url',
          id: l.id,
          label: l.title,
          bytesBefore: bytes,
          value: l.content_url,
          pathPrefix: `lessons/${l.id}`,
        });
      }
    }
    if (Array.isArray(l.image_urls)) {
      const hasBigImg = l.image_urls.some(
        (u) => typeof u === 'string' && u.startsWith('data:') && Buffer.byteLength(u, 'utf8') > MIN_BYTES_TO_MIGRATE
      );
      if (hasBigImg) {
        findings.push({
          table: 'public.lessons',
          column: 'image_urls',
          id: l.id,
          label: l.title,
          bytesBefore: Buffer.byteLength(JSON.stringify(l.image_urls), 'utf8'),
          value: l.image_urls,
          pathPrefix: `lessons/${l.id}/images`,
        });
      }
    }
  }

  // 2) Auditar courses.thumbnail_url
  const { data: courses, error: cErr } = await supabase
    .from('courses')
    .select('id, title, thumbnail_url');
  if (cErr) throw new Error(`Error leyendo public.courses: ${cErr.message}`);

  for (const c of courses || []) {
    if (typeof c.thumbnail_url === 'string' && c.thumbnail_url.startsWith('data:')) {
      const bytes = Buffer.byteLength(c.thumbnail_url, 'utf8');
      if (bytes > MIN_BYTES_TO_MIGRATE) {
        findings.push({
          table: 'public.courses',
          column: 'thumbnail_url',
          id: c.id,
          label: c.title,
          bytesBefore: bytes,
          value: c.thumbnail_url,
          pathPrefix: `thumbnails/${c.id}`,
        });
      }
    }
  }

  // 3) Auditar social_profiles.avatar_url
  const { data: profiles, error: pErr } = await supabase
    .from('social_profiles')
    .select('user_id, avatar_url');
  if (pErr) throw new Error(`Error leyendo public.social_profiles: ${pErr.message}`);

  for (const p of profiles || []) {
    if (typeof p.avatar_url === 'string' && p.avatar_url.startsWith('data:')) {
      const bytes = Buffer.byteLength(p.avatar_url, 'utf8');
      if (bytes > MIN_BYTES_TO_MIGRATE) {
        findings.push({
          table: 'public.social_profiles',
          column: 'avatar_url',
          id: p.user_id,
          label: `avatar(${p.user_id})`,
          bytesBefore: bytes,
          value: p.avatar_url,
          pathPrefix: `avatars/${p.user_id}`,
        });
      }
    }
  }

  console.log(`\nRegistros con Base64 > 50 KB detectados: ${findings.length}`);
  for (const f of findings) {
    console.log(
      ` - ${f.table}.${f.column} | id=${f.id} | "${f.label}" | ${(f.bytesBefore / 1024).toFixed(1)} KB (${f.bytesBefore} bytes)`
    );
  }

  if (DRY_RUN || findings.length === 0) {
    console.log(findings.length === 0 ? '\n✅ Base de datos 100% libre de Base64 gigante.' : '\nDry-run finalizado.');
    return;
  }

  for (const f of findings) {
    if (f.column === 'image_urls' && Array.isArray(f.value)) {
      const nextUrls = [];
      for (let i = 0; i < f.value.length; i++) {
        const u = f.value[i];
        if (typeof u === 'string' && u.startsWith('data:') && Buffer.byteLength(u, 'utf8') > MIN_BYTES_TO_MIGRATE) {
          const parsed = parseDataUri(u);
          if (!parsed) {
            nextUrls.push(u);
            continue;
          }
          const publicUrl = await uploadToCourseMedia(
            `${f.pathPrefix}/img-${i}${parsed.ext}`,
            parsed.buffer,
            parsed.mimeType
          );
          nextUrls.push(publicUrl);
        } else {
          nextUrls.push(u);
        }
      }
      const { error: updErr } = await supabase
        .from('lessons')
        .update({ image_urls: nextUrls, updated_at: new Date().toISOString() })
        .eq('id', f.id);
      if (updErr) throw new Error(`Error actualizando ${f.table} (${f.id}): ${updErr.message}`);
      console.log(`✅ Migrado ${f.table}.${f.column} (${f.id})`);
      continue;
    }

    const parsed = parseDataUri(f.value);
    if (!parsed) {
      console.warn(`⚠️ Formato data URI no reconocido en ${f.table}.${f.column} (${f.id})`);
      continue;
    }

    const storagePath = `${f.pathPrefix}${parsed.ext}`;
    const publicUrl = await uploadToCourseMedia(storagePath, parsed.buffer, parsed.mimeType);
    const bytesAfter = Buffer.byteLength(publicUrl, 'utf8');

    const pkCol = f.table === 'public.social_profiles' ? 'user_id' : 'id';
    const tableName = f.table.replace('public.', '');
    const { data: updated, error: updErr } = await supabase
      .from(tableName)
      .update({ [f.column]: publicUrl, updated_at: new Date().toISOString() })
      .eq(pkCol, f.id)
      .select(pkCol);

    if (updErr || !updated || updated.length === 0) {
      console.log(
        `📦 Subido a Storage (${f.bytesBefore} bytes -> URL ${bytesAfter} bytes): ${publicUrl}`
      );
      console.log(
        `   ⚠️ RLS protegió el UPDATE directo en ${f.table} (${f.id}). Ejecuta este SQL en Supabase SQL Editor:`
      );
      console.log(
        `   UPDATE ${f.table} SET ${f.column} = '${publicUrl}', updated_at = NOW() WHERE ${pkCol} = '${f.id}';`
      );
      continue;
    }

    console.log(
      `✅ Migrado ${f.table}.${f.column} (${f.id}): ${f.bytesBefore} bytes -> ${bytesAfter} bytes (${publicUrl})`
    );
  }
}

main().catch((err) => {
  console.error('❌ Error en migración:', err.message || err);
  process.exit(1);
});
