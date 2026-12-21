import { describe, expect, it } from 'vitest';
import { allocate } from './allocate';
import { accounts, cashOnHand, chargesFor, summarize } from './ledger';
import { formatEur, parseEur } from './money';
import type { Book, Unit } from './types';
import { demoBook } from '../sample/demo';

const sum = (m: Map<unknown, number>) => [...m.values()].reduce((s, v) => s + v, 0);

describe('allocate', () => {
	it('не губи центове при деление на равно', () => {
		const r = allocate(1000, [['a', 1], ['b', 1], ['c', 1]]);
		expect([...r.values()]).toEqual([334, 333, 333]);
		expect(sum(r)).toBe(1000);
	});

	it('сборът е точен и при дробни тегла (идеални части)', () => {
		const weights = [0.0451, 0.0332, 0.0517, 0.0213, 0.0487].map((w, i) => [i, w] as const);
		for (const total of [1, 7, 791, 3500, 81074]) {
			expect(sum(allocate(total, weights))).toBe(total);
		}
	});

	it('пропуска тегла 0 и връща празно, ако няма на кого', () => {
		expect(allocate(500, [['a', 0], ['b', 2]]).get('a')).toBeUndefined();
		expect(allocate(500, [['a', 0]]).size).toBe(0);
	});

	it('работи и с отрицателни суми (корекции)', () => {
		const r = allocate(-100, [['a', 1], ['b', 1], ['c', 1]]);
		expect(sum(r)).toBe(-100);
	});
});

describe('money', () => {
	it('чете и показва суми по български', () => {
		expect(parseEur('12,34')).toBe(1234);
		expect(parseEur('1 234,5 €')).toBe(123450);
		expect(formatEur(-3500)).toBe('−35,00 €');
		expect(formatEur(4120, { sign: true })).toBe('+41,20 €');
	});
});

const unit = (id: string, extra: Partial<Unit> = {}): Unit => ({
	id,
	label: id,
	floor: 1,
	kind: 'apartment',
	areaM2: 50,
	idealPart: 0.25,
	residents: 1,
	pets: 0,
	occupancy: 'occupied',
	...extra
});

const tiny = (): Book => ({
	name: 'Тест',
	units: [
		unit('1', { excludedFrom: ['lift'] }),
		unit('2', { residents: 3 }),
		unit('3', { occupancy: 'empty', residents: 0 }),
		unit('4', { exempt: { reason: 'Домоуправител' } })
	],
	categories: [
		{ id: 'light', name: 'Ток стълбище', rule: { type: 'equal' } },
		{ id: 'lift', name: 'Ток асансьор', rule: { type: 'equal' } },
		{ id: 'clean', name: 'Почистване', rule: { type: 'perResident' } }
	],
	expenses: [
		{ id: 'e1', month: '2026-12', categoryId: 'light', amount: 900 },
		{ id: 'e2', month: '2026-12', categoryId: 'lift', amount: 1000 },
		{ id: 'e3', month: '2026-12', categoryId: 'clean', amount: 1000 }
	],
	payments: [{ id: 'p1', unitId: '2', date: '2026-12-05', amount: 2000, method: 'cash' }],
	opening: { '1': -500 },
	openingCash: 10000
});

describe('ledger', () => {
	it('освободеният имот не получава дял, а изключеният не плаща съответния разход', () => {
		const charges = chargesFor(tiny());
		expect(charges.some((c) => c.unitId === '4')).toBe(false);
		expect(charges.some((c) => c.unitId === '1' && c.categoryId === 'lift')).toBe(false);
	});

	it('всеки разход е разпределен до цент', () => {
		const book = tiny();
		const charges = chargesFor(book);
		for (const e of book.expenses) {
			const total = charges.filter((c) => c.expenseId === e.id).reduce((s, c) => s + c.amount, 0);
			expect(total).toBe(e.amount);
		}
	});

	it('по живущи: необитаван имот се брои за един', () => {
		const clean = chargesFor(tiny()).filter((c) => c.categoryId === 'clean');
		const byUnit = Object.fromEntries(clean.map((c) => [c.unitId, c.amount]));
		expect(byUnit).toEqual({ '1': 200, '2': 600, '3': 200 });
	});

	it('лична сметка = пренесено + платено − дял', () => {
		const a = accounts(tiny());
		expect(a.get('1')).toMatchObject({ opening: -500, charged: 300 + 200, balance: -1000, status: 'owes' });
		expect(a.get('4')?.status).toBe('exempt');
	});

	it('касата = начална наличност + плащания − разходи', () => {
		expect(cashOnHand(tiny())).toBe(10000 + 2000 - 2900);
	});
});

describe('демо данни', () => {
	it('сметките излизат и всичко е разпределено', () => {
		const book = demoBook;
		const s = summarize(book);
		const charged = s.charges.reduce((t, c) => t + c.amount, 0);
		expect(charged).toBe(book.expenses.reduce((t, e) => t + e.amount, 0));
		const parts = book.units.reduce((t, u) => t + u.idealPart, 0);
		expect(parts).toBeCloseTo(1, 6);
	});
});
