// IndexedDB layer. All records have a string `id`.
export const DB_NAME = 'dental-clinic', DB_VERSION = 1;
export const STORES = {
  patients: [], appointments: ['patientId'], treatments: ['patientId','endoId'], endo: ['patientId'],
  followups: ['patientId'], images: ['ownerId','patientId'], transactions: ['patientId'],
  materials: [], moves: ['materialId'], staff: [], attendance: ['staffId'], meta: []
};
let dbp;
export function open() {
  return dbp ||= new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, DB_VERSION);
    r.onupgradeneeded = () => {
      for (const [name, idx] of Object.entries(STORES)) {
        if (r.result.objectStoreNames.contains(name)) continue;
        const s = r.result.createObjectStore(name, {keyPath:'id'});
        idx.forEach(i => s.createIndex(i, i));
      }
    };
    r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); dbp = null; }; res(r.result); };
    r.onerror = () => { dbp = null; rej(r.error); };
  });
}
const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
export async function all(store) { const db = await open(); return req(db.transaction(store).objectStore(store).getAll()); }
export async function get(store, id) { if (!id) return undefined; const db = await open(); return req(db.transaction(store).objectStore(store).get(id)); }
export async function by(store, index, value) { const db = await open(); return req(db.transaction(store).objectStore(store).index(index).getAll(value)); }
export async function keys(store) { const db = await open(); return req(db.transaction(store).objectStore(store).getAllKeys()); }
/** Atomic batch: ops = [['put',store,obj] | ['del',store,id] | ['clear',store]] */
export async function batch(ops) {
  if (!ops.length) return;
  const db = await open();
  return new Promise((res, rej) => {
    const tx = db.transaction([...new Set(ops.map(o => o[1]))], 'readwrite');
    tx.oncomplete = () => res();
    tx.onerror = tx.onabort = () => rej(tx.error || new Error('transaction aborted'));
    try {
      for (const [op, store, v] of ops) {
        const s = tx.objectStore(store);
        if (op === 'put') s.put(v); else if (op === 'del') s.delete(v); else s.clear();
      }
    } catch (e) { tx.abort(); rej(e); }
  });
}
export const put = (store, obj) => batch([['put', store, obj]]).then(() => obj);
export const del = (store, id) => batch([['del', store, id]]);
