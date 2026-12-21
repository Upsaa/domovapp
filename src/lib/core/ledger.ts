import { allocate } from './allocate';
import type { Cents } from './money';
import type { Book, Charge, Month, Rule, Unit, UnitId } from './types';

/** Колко „тежи“ един имот при дадено правило. 0 значи, че не участва. */
export function weightOf(unit: Unit, rule: Rule): number {
	switch (rule.type) {
		case 'equal':
			return 1;
		case 'perResident':
			// Необитаван имот се брои като един обитател. Обитаван без въведени хора също.
			return unit.occupancy === 'empty' ? 1 : Math.max(1, unit.residents + unit.pets);
		case 'idealParts':
			return unit.idealPart;
		case 'selected':
			return rule.units.includes(unit.id) ? 1 : 0;
		case 'none':
			return 0;
	}
}

/** Разпределя всеки разход между имотите според правилото на категорията му. */
export function chargesFor(book: Book): Charge[] {
	const categories = new Map(book.categories.map((c) => [c.id, c]));
	const charges: Charge[] = [];

	for (const expense of book.expenses) {
		const category = categories.get(expense.categoryId);
		if (!category) throw new Error(`Непозната категория: ${expense.categoryId}`);

		const weights = book.units
			.filter((u) => !u.exempt && !u.excludedFrom?.includes(category.id))
			.map((u) => [u.id, weightOf(u, category.rule)] as const);

		for (const [unitId, amount] of allocate(expense.amount, weights)) {
			if (amount !== 0) {
				charges.push({
					unitId,
					expenseId: expense.id,
					month: expense.month,
					categoryId: category.id,
					amount
				});
			}
		}
	}
	return charges;
}

export type Status = 'paid' | 'owes' | 'exempt';

/** Лична сметка на имот: пренесено + платено − дял от разходите. */
export interface Account {
	unitId: UnitId;
	opening: Cents;
	charged: Cents;
	paid: Cents;
	balance: Cents;
	status: Status;
}

export function accounts(book: Book, charges: Charge[] = chargesFor(book)): Map<UnitId, Account> {
	const result = new Map<UnitId, Account>();
	for (const unit of book.units) {
		const opening = book.opening[unit.id] ?? 0;
		result.set(unit.id, { unitId: unit.id, opening, charged: 0, paid: 0, balance: 0, status: 'paid' });
	}
	for (const c of charges) {
		const a = result.get(c.unitId);
		if (a) a.charged += c.amount;
	}
	for (const p of book.payments) {
		const a = result.get(p.unitId);
		if (!a) throw new Error(`Плащане за непознат имот: ${p.unitId}`);
		a.paid += p.amount;
	}
	for (const unit of book.units) {
		const a = result.get(unit.id)!;
		a.balance = a.opening + a.paid - a.charged;
		a.status = unit.exempt && a.balance >= 0 ? 'exempt' : a.balance < 0 ? 'owes' : 'paid';
	}
	return result;
}

/** Пари в касата: начална наличност + всички плащания − всички разходи. */
export function cashOnHand(book: Book): Cents {
	const paid = book.payments.reduce((s, p) => s + p.amount, 0);
	const spent = book.expenses.reduce((s, e) => s + e.amount, 0);
	return book.openingCash + paid - spent;
}

/** Разходите на входа по месеци, за графики и месечния отчет. */
export function expensesByMonth(book: Book): Map<Month, Cents> {
	const out = new Map<Month, Cents>();
	for (const e of [...book.expenses].sort((a, b) => a.month.localeCompare(b.month))) {
		out.set(e.month, (out.get(e.month) ?? 0) + e.amount);
	}
	return out;
}

/** Всичко, което трябва на таблото, изчислено наведнъж. */
export function summarize(book: Book) {
	const charges = chargesFor(book);
	const byUnit = accounts(book, charges);
	const list = [...byUnit.values()];
	const owing = list.filter((a) => a.status === 'owes');
	return {
		charges,
		accounts: byUnit,
		cash: cashOnHand(book),
		owingCount: owing.length,
		owingTotal: owing.reduce((s, a) => s - a.balance, 0),
		paidCount: list.filter((a) => a.status === 'paid').length,
		exemptCount: list.filter((a) => a.status === 'exempt').length,
		byMonth: expensesByMonth(book)
	};
}
