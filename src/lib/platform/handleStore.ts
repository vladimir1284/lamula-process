// Persists File System Access handles in IndexedDB so "Abrir reciente" can re-read a local file
// after a reload. A web page can never open a file from a stored path string; a stored handle is
// the only way, and the browser asks the user for read permission again on the next session.
// Chromium only (other browsers have no handles to store, so every call is a harmless no-op).

const DB_NAME = 'lamula-process';
const STORE = 'file-handles';

function openDb(): Promise<IDBDatabase | null> {
	return new Promise((resolve) => {
		if (typeof indexedDB === 'undefined') {
			resolve(null);
			return;
		}
		const req = indexedDB.open(DB_NAME, 1);
		req.onupgradeneeded = () => req.result.createObjectStore(STORE);
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => resolve(null);
		req.onblocked = () => resolve(null);
	});
}

export async function putPersistedHandle(name: string, handle: unknown): Promise<void> {
	const db = await openDb();
	if (!db) return;
	await new Promise<void>((resolve) => {
		try {
			const tx = db.transaction(STORE, 'readwrite');
			tx.objectStore(STORE).put(handle, name);
			tx.oncomplete = () => resolve();
			tx.onerror = () => resolve();
			tx.onabort = () => resolve();
		} catch {
			resolve(); // handle not structured-cloneable in this browser: persistence is best-effort
		}
	});
	db.close();
}

export async function getPersistedHandle<T>(name: string): Promise<T | undefined> {
	const db = await openDb();
	if (!db) return undefined;
	const value = await new Promise<T | undefined>((resolve) => {
		try {
			const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(name);
			req.onsuccess = () => resolve(req.result as T | undefined);
			req.onerror = () => resolve(undefined);
		} catch {
			resolve(undefined);
		}
	});
	db.close();
	return value;
}
