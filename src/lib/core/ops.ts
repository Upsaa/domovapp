/**
 * Дневник на операциите: всяка промяна е запис, който само се добавя.
 * Текущото състояние се получава, като всички записи се приложат поред.
 * Така историята е пълна (RG-17), а синхронизацията по-късно е проста.
 */
import { monthOf } from './months.ts';
import type { Book, Building, Category, Charge, Entrance, Expense, Month, Payment, Settings, Unit } from './types.ts';

export type Coll = 'buildings' | 'entrances' | 'units' | 'categories' | 'expenses' | 'payments';
type RecordOf<C extends Coll> = Book[C][number];

export type Op =
	| { t: 'init'; settings: Settings }
	| { t: 'settings'; settings: Partial<Settings> }
	| { t: 'put'; c: Coll; r: Building | Entrance | Unit | Category | Expense | Payment }
	| { t: 'del'; c: Coll; id: string; reason?: string }
	| { t: 'reverse'; id: string; reason: string; at: string }
	| { t: 'close'; month: Month; at: string; charges: Charge[] };

/** Запис в историята. */
export interface Entry {
	n: number;
	at: string;
	text: string;
	op: Op;
}

export const FORMAT_VERSION = 1;

export function emptyBook(settings: Settings): Book {
	return {
		settings,
		buildings: [],
		entrances: [],
		units: [],
		categories: [],
		expenses: [],
		payments: [],
		closures: []
	};
}

export function isClosed(book: Book, month: Month): boolean {
	return book.closures.some((c) => c.month === month);
}

/** Месецът, за който е записът — за проверката на заключените месеци. */
function monthOfRecord(c: Coll, rec: object): Month | null {
	const r = rec as { month?: string; date?: string };
	if (c === 'expenses' && r.month) return r.month;
	if (c === 'payments' && r.date) return monthOf(r.date);
	return null;
}

/**
 * Проверява дали операцията е позволена. Връща текст на грешката или null.
 * Правилата идват от спецификацията v0.2 (RG-13…RG-16).
 */
export function check(book: Book | null, op: Op): string | null {
	if (op.t === 'init') return book ? 'Етажната собственост вече е създадена.' : null;
	if (!book) return 'Няма етажна собственост.';

	if (op.t === 'put' || op.t === 'del') {
		const coll = book[op.c] as Array<{ id: string; month?: string; date?: string }>;
		const existing = coll.find((x) => x.id === (op.t === 'put' ? op.r.id : op.id));
		if (op.t === 'del' && !existing) return 'Записът не съществува.';
		for (const rec of [existing, op.t === 'put' ? op.r : undefined]) {
			const m = rec ? monthOfRecord(op.c, rec) : null;
			if (m && isClosed(book, m)) return `Месецът ${m} е приключен и не може да се променя.`;
			if (m && m < book.settings.startMonth) return `Месецът ${m} е преди началото на воденето.`;
		}
		if (op.t === 'del' && op.c === 'payments') return 'Плащане не се изтрива — сторнира се с причина.';
		if (op.t === 'put' && op.c === 'payments' && existing) return 'Плащане не се променя — сторнира се и се въвежда ново.';
		if (op.t === 'put' && (op.c === 'expenses' || op.c === 'payments')) {
			const amount = (op.r as Expense | Payment).amount;
			if (!Number.isInteger(amount) || amount <= 0) return 'Сумата трябва да е по-голяма от нула.';
		}
		if (op.t === 'del' && op.c === 'units') {
			if (book.payments.some((p) => p.unitId === op.id)) return 'Имотът има плащания и не може да се изтрие.';
			if (book.closures.some((cl) => cl.charges.some((ch) => ch.unitId === op.id)))
				return 'Имотът участва в приключен месец и не може да се изтрие.';
		}
		if (op.t === 'del' && op.c === 'categories' && book.expenses.some((e) => e.categoryId === op.id))
			return 'Категорията има разходи и не може да се изтрие.';
		if (op.t === 'del' && op.c === 'entrances' && book.units.some((u) => u.entranceId === op.id))
			return 'Входът има имоти. Първо преместете или изтрийте имотите.';
		if (op.t === 'del' && op.c === 'buildings' && book.entrances.some((e) => e.buildingId === op.id))
			return 'Сградата има входове.';
		if (op.t === 'del' && op.c === 'expenses' && !op.reason) return 'Нужна е причина.';
		return null;
	}
	if (op.t === 'reverse') {
		const p = book.payments.find((x) => x.id === op.id);
		if (!p) return 'Плащането не съществува.';
		if (p.reversed) return 'Плащането вече е сторнирано.';
		if (!op.reason.trim()) return 'Нужна е причина.';
		if (isClosed(book, monthOf(p.date))) return 'Плащането е в приключен месец.';
		return null;
	}
	if (op.t === 'close') {
		if (isClosed(book, op.month)) return 'Месецът вече е приключен.';
		if (op.month < book.settings.startMonth) return 'Месецът е преди началото на воденето.';
		const open = lastOpenBefore(book, op.month);
		if (open) return `Първо приключете ${open}.`;
		return null;
	}
	if (op.t === 'settings') {
		if (op.settings.startMonth && book.closures.length) return 'Началото не се променя след първото приключване.';
		return null;
	}
	return null;
}

/** Най-ранният неприключен месец преди month (RG-16). */
function lastOpenBefore(book: Book, month: Month): Month | null {
	let m = book.settings.startMonth;
	while (m < month) {
		if (!isClosed(book, m)) return m;
		const [y, mo] = m.split('-').map(Number);
		m = mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, '0')}`;
	}
	return null;
}

/** Прилага операция и връща нова книга. Не проверява — за това е check(). */
export function apply(book: Book | null, op: Op): Book {
	if (op.t === 'init') return emptyBook(op.settings);
	if (!book) throw new Error('Няма етажна собственост');
	switch (op.t) {
		case 'settings':
			return { ...book, settings: { ...book.settings, ...op.settings } };
		case 'put': {
			const coll = book[op.c] as Array<RecordOf<Coll>>;
			const i = coll.findIndex((x) => x.id === op.r.id);
			const next = i === -1 ? [...coll, op.r] : coll.map((x, j) => (j === i ? op.r : x));
			return { ...book, [op.c]: next };
		}
		case 'del': {
			const coll = book[op.c] as Array<RecordOf<Coll>>;
			return { ...book, [op.c]: coll.filter((x) => x.id !== op.id) };
		}
		case 'reverse':
			return {
				...book,
				payments: book.payments.map((p) =>
					p.id === op.id ? { ...p, reversed: { reason: op.reason, at: op.at } } : p
				)
			};
		case 'close':
			return { ...book, closures: [...book.closures, { month: op.month, at: op.at, charges: op.charges }] };
	}
}

export function replay(entries: Entry[]): Book | null {
	let book: Book | null = null;
	for (const e of entries) book = apply(book, e.op);
	return book;
}

export function nextReceipt(book: Book): number {
	return book.payments.reduce((m, p) => Math.max(m, p.receipt), 0) + 1;
}

export function newId(prefix = ''): string {
	const rnd = globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36);
	return prefix + rnd.replace(/-/g, '').slice(0, 12);
}
