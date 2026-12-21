/** Текущата етажна собственост: дневник → книга → изчисления. */
import { summarize } from '../core/ledger.ts';
import { apply, check, replay, type Entry, type Op } from '../core/ops.ts';
import type { Book } from '../core/types.ts';
import { getBook, requestPersist, saveBook, setCurrentId, type StoredBook } from './db.ts';

class BookStore {
	rec = $state<StoredBook | null>(null);
	loading = $state(true);
	error = $state<string | null>(null);

	book = $derived<Book | null>(this.rec ? replay(this.rec.entries) : null);
	sum = $derived(this.book ? summarize(this.book) : null);

	async load(id: string | null): Promise<boolean> {
		this.loading = true;
		this.rec = id ? ((await getBook(id)) ?? null) : null;
		this.loading = false;
		if (this.rec) setCurrentId(this.rec.id);
		return !!this.rec;
	}

	/** Записва една или няколко операции. Връща текст на грешката или null. */
	async run(items: Array<{ op: Op; text: string }>): Promise<string | null> {
		if (!this.rec) return 'Няма отворена етажна собственост.';
		let book = this.book;
		const at = new Date().toISOString();
		const added: Entry[] = [];
		let n = this.rec.entries.length;
		for (const { op, text } of items) {
			const err = check(book, op);
			if (err) return err;
			book = apply(book, op);
			added.push({ n: ++n, at, text, op });
		}
		const name = book?.settings.name ?? this.rec.name;
		this.rec = { ...this.rec, name, entries: [...this.rec.entries, ...added], updatedAt: at };
		await saveBook(this.rec);
		return null;
	}

	async markBackup() {
		if (!this.rec) return;
		this.rec = { ...this.rec, lastBackup: new Date().toISOString(), backupEntries: this.rec.entries.length };
		await saveBook(this.rec);
	}

	/** Нужно ли е напомняне за архив (EF-12). */
	needsBackup = $derived.by(() => {
		const r = this.rec;
		if (!r || r.entries.length <= 1) return false;
		if (!r.lastBackup) return true;
		const old = Date.now() - new Date(r.lastBackup).getTime() > 7 * 864e5;
		return old && (r.backupEntries ?? 0) < r.entries.length;
	});
}

export const store = new BookStore();

export async function createBook(id: string, name: string, entries: Entry[]): Promise<void> {
	const rec: StoredBook = { id, name, entries, updatedAt: new Date().toISOString() };
	await saveBook(rec);
	setCurrentId(id);
	requestPersist();
}
