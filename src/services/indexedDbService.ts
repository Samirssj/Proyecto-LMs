/**
/**
 * Servicio de Almacenamiento Local de Archivos Multimedia Pesados (IndexedDB)
 * Permite persistir y recuperar videos (MP4/WebM) y presentaciones en el navegador
 * sin el límite de 5 MB de localStorage y sin que se expiren los Object URLs de sesión.
 */

const DB_NAME = 'OpenLMS_MediaDB';
const DB_VERSION = 1;
const STORE_NAME = 'media_blobs';

let cachedDbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (cachedDbPromise) {
    return cachedDbPromise;
  }
  cachedDbPromise = new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      cachedDbPromise = null;
      return reject(new Error('IndexedDB no está disponible en este entorno.'));
    }
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onclose = () => {
        cachedDbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      cachedDbPromise = null;
      reject(req.error);
    };
  });
  return cachedDbPromise;
}

/**
 * Guarda un Blob o File de video/audio/presentación en IndexedDB bajo una clave única
 */
export async function storeMediaBlob(key: string, blob: Blob | File): Promise<void> {
  if (!key) return;
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(blob, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.warn('[indexedDbService] No se pudo guardar blob:', err);
  }
}

/**
 * Recupera un Blob de video/audio/presentación desde IndexedDB
 */
export async function getMediaBlob(key: string): Promise<Blob | null> {
  if (!key) return null;
  try {
    const db = await openDb();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => {
        const result = req.result;
        if (result instanceof Blob) {
          resolve(result);
        } else {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

/**
 * Elimina un recurso multimedia de IndexedDB
 */
export async function removeMediaBlob(key: string): Promise<void> {
  if (!key) return;
  try {
    const db = await openDb();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignorar
  }
}

