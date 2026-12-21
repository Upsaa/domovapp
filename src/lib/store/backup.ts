/** Архив във файл (RG-19): един JSON с версия на формата и целия дневник. */
import { FORMAT_VERSION, replay, type Entry } from '../core/ops.ts';
import type { StoredBook } from './db.ts';

interface BackupFile {
	format: 'domovapp';
	version: number;
	exportedAt: string;
	book: { id: string; name: string; entries: Entry[] };
}

export function backupFileName(name: string, date = new Date()): string {
	const safe = name.replace(/[^\p{L}\p{N} _-]+/gu, '').trim().replace(/\s+/g, '-') || 'vhod';
	const d = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
	return `domovapp-${safe}-${d}.json`;
}

export function downloadBackup(rec: StoredBook): void {
	const data: BackupFile = {
		format: 'domovapp',
		version: FORMAT_VERSION,
		exportedAt: new Date().toISOString(),
		book: { id: rec.id, name: rec.name, entries: rec.entries }
	};
	const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
	const a = document.createElement('a');
	a.href = URL.createObjectURL(blob);
	a.download = backupFileName(rec.name);
	a.click();
	setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export interface ParsedBackup {
	id: string;
	name: string;
	entries: Entry[];
	exportedAt: string;
	units: number;
	payments: number;
	expenses: number;
}

export async function readBackup(file: File): Promise<ParsedBackup> {
	let data: BackupFile;
	try {
		data = JSON.parse(await file.text());
	} catch {
		throw new Error('Файлът не е архив на Domovapp.');
	}
	if (data?.format !== 'domovapp' || !Array.isArray(data.book?.entries)) throw new Error('Файлът не е архив на Domovapp.');
	if (data.version > FORMAT_VERSION) throw new Error('Архивът е от по-нова версия на Domovapp. Обновете страницата.');
	const book = replay(data.book.entries);
	if (!book) throw new Error('Архивът е празен.');
	return {
		id: data.book.id,
		name: data.book.name,
		entries: data.book.entries,
		exportedAt: data.exportedAt,
		units: book.units.length,
		payments: book.payments.length,
		expenses: book.expenses.length
	};
}
