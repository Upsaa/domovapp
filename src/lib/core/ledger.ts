import { allocate } from './allocate.ts';
import type { Cents } from './money.ts';
import { monthOf, monthRange } from './months.ts';
import type { Book, Category, Charge, Expense, Method, Month, Scope, Unit } from './types.ts';

/** Тегло на имот по правило (RG-04). 0 значи, че не участва. */
export function weightOf(unit: Unit, method: Method): number {
	switch (method) {
		case 'equal':
			return 1;
		case 'perResident':
			if (unit.occupancy !== 'occupied') return 1;
			return Math.max(1, unit.residents - unit.kidsUnder6 + unit.pets);
		case 'idealParts':
			return unit.idealPart && unit.idealPart > 0 ? unit.idealPart : 0;
		case 'none':
			return 0;
	}
}

function inScope(book: Book, unit: Unit, scope: Scope): boolean {
	if (scope.level === 'all') return true;
	if (scope.level === 'entrance') return unit.entranceId === scope.id;
	const entrance = book.entrances.find((e) => e.id === unit.entranceId);
	return entrance?.buildingId === scope.id;
}

/** Имотите, които участват в разхода (RG-03, RG-06). */
export function eligibleUnits(book: Book, expense: Expense, category: Category): Unit[] {
	return book.units.filter(
		(u) =>
			u.participates &&
			!u.exempt &&
			inScope(book, u, expense.scope) &&
			!u.excludedFrom?.includes(category.id) &&
			(!category.onlyKinds?.length || category.onlyKinds.includes(u.kind)) &&
			(!category.onlyUnits?.length || category.onlyUnits.includes(u.id))
	);
}

function spread(
	amount: Cents,
	units: Unit[],
	weight: (u: Unit) => number,
	base: Omit<Charge, 'unitId' | 'amount' | 'weight' | 'totalWeight' | 'base'>
): Charge[] {
	const weights = units.map((u) => [u, weight(u)] as const).filter(([, w]) => w > 0);
	const total = weights.reduce((s, [, w]) => s + w, 0);
	const shares = allocate(amount, weights.map(([u, w]) => [u.id, w] as const));
	return weights
		.map(([u, w]) => ({ ...base, unitId: u.id, amount: shares.get(u.id) ?? 0, weight: w, totalWeight: total, base: amount }))
		.filter((c) => c.amount !== 0);
}

/** Минималната работна заплата за годината или последната известна преди нея. */
export function minWageFor(book: Book, year: number): Cents {
	const years = Object.keys(book.settings.minWage).map(Number).filter((y) => y <= year).sort((a, b) => b - a);
	return years.length ? book.settings.minWage[String(years[0])] : 0;
}

/** Вноските за фонд „Ремонт“ за месец (RG-07). */
export function fundCharges(book: Book, month: Month): Charge[] {
	const { method, amount } = book.settings.fund;
	const units = book.units.filter((u) => u.participates && !u.exempt);
	const base = { month, source: 'fund' as const };
	if (method === 'fixed' && amount > 0) {
		return units.map((u) => ({ ...base, unitId: u.id, amount, weight: 1, totalWeight: units.length, base: amount * units.length }));
	}
	if (method === 'legalMin') {
		const perUnit = Math.round(minWageFor(book, Number(month.slice(0, 4))) / 100);
		if (perUnit <= 0) return [];
		return units.map((u) => ({ ...base, unitId: u.id, amount: perUnit, weight: 1, totalWeight: units.length, base: perUnit * units.length }));
	}
	if (method === 'idealParts' && amount > 0) {
		return spread(amount, units, (u) => weightOf(u, 'idealParts'), base);
	}
	return [];
}

/** Дяловете за месец: от приключването, ако е приключен (RG-15), иначе изчислени сега. */
export function chargesForMonth(book: Book, month: Month): Charge[] {
	const closed = book.closures.find((c) => c.month === month);
	if (closed) return closed.charges;
	const categories = new Map(book.categories.map((c) => [c.id, c]));
	const out: Charge[] = [];
	for (const e of book.expenses.filter((x) => x.month === month)) {
		const cat = categories.get(e.categoryId);
		if (!cat || cat.method === 'none') continue;
		out.push(
			...spread(e.amount, eligibleUnits(book, e, cat), (u) => weightOf(u, cat.method), {
				month,
				source: 'expense',
				expenseId: e.id,
				categoryId: cat.id
			})
		);
	}
	out.push(...fundCharges(book, month));
	return out;
}

/** До кой месец се смята: текущият или последният с разход, който е по-късен. */
export function lastMonth(book: Book, today: Date = new Date()): Month {
	const latest = book.expenses.reduce((m, e) => (e.month > m ? e.month : m), monthOf(today));
	return latest < book.settings.startMonth ? book.settings.startMonth : latest;
}

export function allCharges(book: Book, upTo: Month = lastMonth(book)): Charge[] {
	return monthRange(book.settings.startMonth, upTo).flatMap((m) => chargesForMonth(book, m));
}

export type Status = 'paid' | 'owes' | 'exempt';

export interface Account {
	unitId: string;
	opening: Cents;
	/** Дялове от разходите. */
	charged: Cents;
	/** Вноски за фонда. */
	fund: Cents;
	/** Плащания (без сторнираните). */
	paid: Cents;
	/** Разходи, платени лично от имота (RG-12). */
	paidExpenses: Cents;
	balance: Cents;
	status: Status;
}

export function accounts(book: Book, charges: Charge[] = allCharges(book)): Map<string, Account> {
	const out = new Map<string, Account>();
	for (const u of book.units) {
		out.set(u.id, { unitId: u.id, opening: u.opening, charged: 0, fund: 0, paid: 0, paidExpenses: 0, balance: 0, status: 'paid' });
	}
	for (const c of charges) {
		const a = out.get(c.unitId);
		if (!a) continue;
		if (c.source === 'fund') a.fund += c.amount;
		else a.charged += c.amount;
	}
	for (const p of book.payments) {
		const a = out.get(p.unitId);
		if (a && !p.reversed) a.paid += p.amount;
	}
	for (const e of book.expenses) {
		if (e.paid.from === 'unit') {
			const a = out.get(e.paid.unitId);
			if (a) a.paidExpenses += e.amount;
		}
	}
	for (const u of book.units) {
		const a = out.get(u.id)!;
		a.balance = a.opening + a.paid + a.paidExpenses - a.charged - a.fund;
		a.status = a.balance < 0 ? 'owes' : u.exempt ? 'exempt' : 'paid';
	}
	return out;
}

/** Каса (RG-10). */
export function cashOnHand(book: Book): Cents {
	const paid = book.payments.reduce((s, p) => s + (p.reversed ? 0 : p.amount), 0);
	const spent = book.expenses.reduce((s, e) => s + (e.paid.from === 'unit' ? 0 : e.amount), 0);
	return book.settings.openingCash + paid - spent;
}

/** Фонд „Ремонт“ (RG-11): начислено − платено от фонда. */
export function fundBalance(book: Book, charges: Charge[] = allCharges(book)): Cents {
	const accrued = charges.reduce((s, c) => s + (c.source === 'fund' ? c.amount : 0), 0);
	const spent = book.expenses.reduce((s, e) => s + (e.paid.from === 'fund' ? e.amount : 0), 0);
	return accrued - spent;
}

export function expensesByMonth(book: Book): Map<Month, Cents> {
	const out = new Map<Month, Cents>();
	for (const e of [...book.expenses].sort((a, b) => a.month.localeCompare(b.month))) {
		out.set(e.month, (out.get(e.month) ?? 0) + e.amount);
	}
	return out;
}

export interface Issue {
	text: string;
}

/** Проверки за целостта: сборът на дяловете = разхода; разходи без участници. */
export function checks(book: Book, month?: Month): Issue[] {
	const issues: Issue[] = [];
	const cats = new Map(book.categories.map((c) => [c.id, c]));
	for (const e of book.expenses.filter((x) => !month || x.month === month)) {
		const cat = cats.get(e.categoryId);
		if (!cat) {
			issues.push({ text: `Разход без категория (${e.month}).` });
			continue;
		}
		if (cat.method === 'none') continue;
		const sum = chargesForMonth(book, e.month)
			.filter((c) => c.expenseId === e.id)
			.reduce((s, c) => s + c.amount, 0);
		if (sum === 0) issues.push({ text: `„${cat.name}“ (${e.month}) няма участващи имоти — плаща се само от касата.` });
		else if (sum !== e.amount) issues.push({ text: `„${cat.name}“ (${e.month}): дяловете не се връзват със сумата.` });
	}
	return issues;
}

export function summarize(book: Book) {
	const charges = allCharges(book);
	const byUnit = accounts(book, charges);
	const list = [...byUnit.values()];
	const owing = list.filter((a) => a.status === 'owes');
	return {
		charges,
		accounts: byUnit,
		cash: cashOnHand(book),
		fund: fundBalance(book, charges),
		owingCount: owing.length,
		owingTotal: owing.reduce((s, a) => s - a.balance, 0),
		paidCount: list.filter((a) => a.status === 'paid').length,
		exemptCount: list.filter((a) => a.status === 'exempt').length,
		byMonth: expensesByMonth(book)
	};
}
