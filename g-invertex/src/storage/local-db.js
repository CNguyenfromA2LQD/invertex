import { DEFAULT_GOOGLE_CLIENT_ID } from '../core/config.js';
import { CLIENT_ID_STORAGE_KEY } from './project-state.js';

// --- 9.1 IndexedDB wrapper with safe in-memory fallback ---
export let LocalProjectDB;

export function generateProjectId() {
  return 'proj_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
}

export function getConfiguredClientId() {
  if (DEFAULT_GOOGLE_CLIENT_ID && DEFAULT_GOOGLE_CLIENT_ID.trim()) {
    return DEFAULT_GOOGLE_CLIENT_ID.trim();
  }
  try {
    const saved = localStorage.getItem(CLIENT_ID_STORAGE_KEY);
    return saved ? saved.trim() : '';
  } catch (_) {
    return '';
  }
}

// Khởi tạo: các lệnh có tác dụng phụ của module này, main.js gọi theo thứ tự cố định.
export function __init() {
  LocalProjectDB = (() => {
    const DB_NAME = 'OlympiadDGS_DB';
    const STORE = 'projects';
    const memFallback = new Map();
    let dbPromise = null;

    function open() {
      if (dbPromise) return dbPromise;
      dbPromise = new Promise((resolve) => {
        try {
          if (typeof indexedDB === 'undefined') { resolve(null); return; }
          const req = indexedDB.open(DB_NAME, 1);
          req.onupgradeneeded = (e) => {
            const db = e.target.result;
            if (!db.objectStoreNames.contains(STORE)) {
              db.createObjectStore(STORE, { keyPath: 'id' });
            }
          };
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => resolve(null);
        } catch (_) {
          resolve(null);
        }
      });
      return dbPromise;
    }

    async function getAll() {
      const db = await open();
      if (!db) return Array.from(memFallback.values()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(STORE, 'readonly');
          const req = tx.objectStore(STORE).getAll();
          req.onsuccess = () => resolve((req.result || []).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)));
          req.onerror = () => resolve(Array.from(memFallback.values()));
        } catch (_) {
          resolve(Array.from(memFallback.values()));
        }
      });
    }

    async function get(id) {
      if (!id) return null;
      const db = await open();
      if (!db) return memFallback.get(id) || null;
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(STORE, 'readonly');
          const req = tx.objectStore(STORE).get(id);
          req.onsuccess = () => resolve(req.result || null);
          req.onerror = () => resolve(memFallback.get(id) || null);
        } catch (_) {
          resolve(memFallback.get(id) || null);
        }
      });
    }

    async function put(record) {
      if (!record || !record.id) return;
      memFallback.set(record.id, record);
      const db = await open();
      if (!db) return;
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(STORE, 'readwrite');
          tx.objectStore(STORE).put(record);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch (_) {
          resolve();
        }
      });
    }

    async function remove(id) {
      memFallback.delete(id);
      const db = await open();
      if (!db) return;
      return new Promise((resolve) => {
        try {
          const tx = db.transaction(STORE, 'readwrite');
          tx.objectStore(STORE).delete(id);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch (_) {
          resolve();
        }
      });
    }

    return { open, getAll, get, put, remove };
  })();
}
