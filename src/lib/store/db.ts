/**
 * Съхранение в браузъра (IndexedDB). Всяка етажна собственост е един запис
 * с целия си дневник на операциите. Нищо не напуска устройството.
 */
import type { Entry } from '../core/ops.ts';

export interface StoredBook {
	id: string;
	name: string;
	entries: Entry[];
	updatedAt: string;
	/** Кога е изтеглен последният архив. */
	lastBackup?: string;
	/** Брой записи към последния архив — за напомнянето (EF-12). */
	backupEntries?: number;
}

const DB = 'domovapp';
const STORE = 'books';

function open(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		const req = indexedDB.open(DB, 1);
		req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => reject(req.error);
	});
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
	const db = await open();
	return new Promise((resolve, reject) => {
		const t = db.transaction(STORE, mode);
		const req = fn(t.objectStore(STORE));
		t.oncomplete = () => {
			db.close();
			resolve(req.result);
		};
		t.onerror = () => reject(t.error);
	});
}

export const listBooks = () => tx<StoredBook[]>('readonly', (s) => s.getAll() as IDBRequest<StoredBook[]>);
export const getBook = (id: string) => tx<StoredBook | undefined>('readonly', (s) => s.get(id) as IDBRequest<StoredBook | undefined>);
export const saveBook = (b: StoredBook) => tx('readwrite', (s) => s.put(plain(b)));
export const deleteBook = (id: string) => tx('readwrite', (s) => s.delete(id));

/** Обикновено копие, без прокси обекти — за запис в IndexedDB. */
function plain<T>(v: T): T {
	return JSON.parse(JSON.stringify(v));
}

/** Моли браузъра да не трие данните (Safari и почистване). */
export async function requestPersist(): Promise<boolean> {
	if (!navigator.storage?.persist) return false;
	if (await navigator.storage.persisted?.()) return true;
	return navigator.storage.persist();
}

export async function isPersisted(): Promise<boolean> {
	return (await navigator.storage?.persisted?.()) ?? false;
}

const CURRENT = 'domovapp.current';
export const currentId = () => localStorage.getItem(CURRENT);
export const setCurrentId = (id: string) => localStorage.setItem(CURRENT, id);
export const clearCurrentId = () => localStorage.removeItem(CURRENT);
