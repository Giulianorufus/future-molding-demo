// IndexedDB stores original CAD files and named saved setups, without changing v1 drawing records.
const DB_NAME = "appdb";
const DB_VERSION = 3;
const STORE_DRAWINGS = "drawings";
const STORE_STAMPATE = "stampate";
const STORE_CONFRONTI = "carico-stampata";

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    let blocked = false;
    req.onupgradeneeded = () => {
      for (const store of [STORE_DRAWINGS, STORE_STAMPATE]) {
        if (!req.result.objectStoreNames.contains(store)) req.result.createObjectStore(store, { keyPath: "id" });
      }
      if (!req.result.objectStoreNames.contains(STORE_CONFRONTI)) {
        const comparisons = req.result.createObjectStore(STORE_CONFRONTI, { keyPath: "id" });
        comparisons.createIndex("stampataRevision", "stampataRevisionId");
      }
    };
    req.onblocked = () => {
      blocked = true;
      reject(new Error("Chiudi le altre schede di Future Molding e riprova ad aprire l’archivio."));
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => db.close();
      if (blocked) db.close();
      else resolve(db);
    };
    req.onerror = () => reject(req.error);
  });
}

async function transaction<T>(
  name: string, mode: IDBTransactionMode, operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDB();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(name, mode);
      const request = operation(tx.objectStore(name));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () => reject(tx.error ?? request.error);
      tx.onabort = () => reject(tx.error ?? new Error("Archivio locale non disponibile."));
    });
  } finally { db.close(); }
}

type StoredDrawing = { id: string; blob: Blob; type: string };
export async function saveDrawingFile(id: string, file: Blob): Promise<void> {
  await transaction(STORE_DRAWINGS, "readwrite", store =>
    store.put({ id, blob: file, type: file.type || "application/octet-stream" }));
}

export async function deleteDrawingFile(id: string): Promise<void> {
  await transaction(STORE_DRAWINGS, "readwrite", store => store.delete(id));
}

export async function getDrawingBlob(id: string): Promise<{ blob: Blob; type: string } | null> {
  return (await transaction<StoredDrawing | undefined>(STORE_DRAWINGS, "readonly", store => store.get(id))) ?? null;
}

export async function getDrawingURL(id: string): Promise<{ url: string; type: string } | null> {
  const drawing = await getDrawingBlob(id);
  return drawing ? { url: URL.createObjectURL(drawing.blob), type: drawing.type } : null;
}

export function revokeURL(url: string) {
  URL.revokeObjectURL(url);
}

export async function addStampataRecord(record: { id: string }): Promise<void> {
  await transaction(STORE_STAMPATE, "readwrite", store => store.add(record));
}

export function readStampataRecords(): Promise<unknown[]> {
  return transaction(STORE_STAMPATE, "readonly", store => store.getAll());
}

export async function addComparisonRecord(record: { id: string; stampataRevisionId: string }): Promise<void> {
  await transaction(STORE_CONFRONTI, "readwrite", store => store.add(record));
}

export function readComparisonRecords(stampataRevisionId: string): Promise<unknown[]> {
  return transaction(STORE_CONFRONTI, "readonly", store => store.index("stampataRevision").getAll(stampataRevisionId));
}
