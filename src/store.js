// On-device storage (IndexedDB). Nothing here ever leaves the device unless the person shares it.
//   projects: organizer projects       clips: recorded or imported takes (Blob + details)
//   guides:   organizer-recorded guides (WAV Blob)       settings: small key/value pairs

const DB_NAME = 'ensembleOfYou';
const VERSION = 1;
let dbp = null;

function db() {
  if (!dbp) {
    dbp = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, VERSION);
      req.onupgradeneeded = () => {
        const d = req.result;
        d.createObjectStore('projects', { keyPath: 'id' });
        const c = d.createObjectStore('clips', { keyPath: 'id' });
        c.createIndex('project', 'projectId');
        const g = d.createObjectStore('guides', { keyPath: 'id' });
        g.createIndex('project', 'projectId');
        d.createObjectStore('settings');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbp;
}

function tx(store, mode, fn) {
  return db().then((d) => new Promise((resolve, reject) => {
    const t = d.transaction(store, mode);
    const s = t.objectStore(store);
    let result;
    Promise.resolve(fn(s)).then((r) => { result = r; });
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('Storage was interrupted'));
  }));
}

const req2p = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export const put = (store, value) => tx(store, 'readwrite', (s) => req2p(s.put(value)));
export const get = (store, id) => tx(store, 'readonly', (s) => req2p(s.get(id)));
export const del = (store, id) => tx(store, 'readwrite', (s) => req2p(s.delete(id)));
export const all = (store) => tx(store, 'readonly', (s) => req2p(s.getAll()));
export const byProject = (store, projectId) =>
  tx(store, 'readonly', (s) => req2p(s.index('project').getAll(projectId)));

export async function deleteProjectMedia(projectId) {
  const clips = await byProject('clips', projectId);
  const guides = await byProject('guides', projectId);
  await tx('clips', 'readwrite', (s) => Promise.all(clips.map((c) => req2p(s.delete(c.id)))));
  await tx('guides', 'readwrite', (s) => Promise.all(guides.map((g) => req2p(s.delete(g.id)))));
  return clips.length + guides.length;
}

export const getSetting = (key) => tx('settings', 'readonly', (s) => req2p(s.get(key)));
export const setSetting = (key, value) => tx('settings', 'readwrite', (s) => req2p(s.put(value, key)));

// Ask the browser not to clear our storage under pressure (helps on iPhone).
export function persist() {
  return navigator.storage?.persist?.().catch(() => false);
}
