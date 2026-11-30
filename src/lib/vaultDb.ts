import { MediaKind, StatusItem } from '../types';

const DB_NAME = 'StatusStickerSaverDB';
const DB_VERSION = 2;
const STATUS_STORE = 'savedStatuses';
const HANDLE_STORE = 'folderHandles';

interface StoredStatusRecord {
  id: string;
  name: string;
  title: string;
  kind: MediaKind;
  mimeType: string;
  size: number;
  createdAt: number;
  savedAt: number;
  durationSec?: number;
  isRealVideo?: boolean;
  blob: Blob;
}

interface StoredFolderHandle {
  key: 'whatsapp_statuses';
  name: string;
  handle: FileSystemDirectoryHandle;
  updatedAt: number;
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STATUS_STORE)) {
        const store = db.createObjectStore(STATUS_STORE, { keyPath: 'id' });
        store.createIndex('savedAt', 'savedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(HANDLE_STORE)) {
        db.createObjectStore(HANDLE_STORE, { keyPath: 'key' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function getAllSavedStatusIds(): Promise<string[]> {
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STATUS_STORE, 'readonly');
      const req = tx.objectStore(STATUS_STORE).getAllKeys();
      req.onsuccess = () => {
        const keys = (req.result as IDBValidKey[]) || [];
        resolve(keys.map((k) => String(k)));
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function getAllSavedStatuses(): Promise<StatusItem[]> {
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STATUS_STORE, 'readonly');
      const req = tx.objectStore(STATUS_STORE).getAll();
      req.onsuccess = () => {
        const records = (req.result as StoredStatusRecord[]) || [];
        const items: StatusItem[] = records
          .sort((a, b) => b.savedAt - a.savedAt)
          .map((rec) => ({
            id: rec.id,
            name: rec.name,
            title: rec.title,
            kind: rec.kind,
            mimeType: rec.mimeType,
            size: rec.size,
            createdAt: rec.createdAt,
            savedAt: rec.savedAt,
            durationSec: rec.durationSec,
            isRealVideo: rec.isRealVideo,
            savedToGallery: true,
            blob: rec.blob,
            previewUrl: URL.createObjectURL(rec.blob),
          }));
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function putSavedStatus(item: StatusItem, blob: Blob): Promise<void> {
  const db = await openDB();
  const record: StoredStatusRecord = {
    id: item.id,
    name: item.name,
    title: item.title,
    kind: item.kind,
    mimeType: item.mimeType,
    size: blob.size || item.size,
    createdAt: item.createdAt,
    savedAt: item.savedAt ?? Date.now(),
    durationSec: item.durationSec,
    isRealVideo: item.isRealVideo,
    blob,
  };
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STATUS_STORE, 'readwrite');
    tx.objectStore(STATUS_STORE).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteSavedStatus(id: string): Promise<void> {
  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STATUS_STORE, 'readwrite');
    tx.objectStore(STATUS_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function saveWhatsAppFolderHandle(
  handle: FileSystemDirectoryHandle
): Promise<void> {
  try {
    const db = await openDB();
    const record: StoredFolderHandle = {
      key: 'whatsapp_statuses',
      name: handle.name,
      handle,
      updatedAt: Date.now(),
    };
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(HANDLE_STORE, 'readwrite');
      tx.objectStore(HANDLE_STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore on browsers that cannot clone directory handles
  }
}

export async function getWhatsAppFolderHandle(): Promise<FileSystemDirectoryHandle | null> {
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(HANDLE_STORE, 'readonly');
      const req = tx.objectStore(HANDLE_STORE).get('whatsapp_statuses');
      req.onsuccess = () => {
        const res = req.result as StoredFolderHandle | undefined;
        resolve(res ? res.handle : null);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}
