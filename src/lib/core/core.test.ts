import { describe, expect, it } from 'vitest';
import { allocate } from './allocate.ts';
import { accounts, allCharges, cashOnHand, chargesForMonth, checks, fundBalance, summarize, weightOf } from './ledger.ts';
import { formatEur, parseEur } from './money.ts';
import { monthRange } from './months.ts';
import { apply, check, nextReceipt, replay, type Op } from './ops.ts';
import { MIN_WAGE, newUnit, setupOps, toEntries } from './setup.ts';
import type { Book, Expense, Payment } from './types.ts';
import { demoBook } from '../sample/demo.ts';

const sum = (m: Map<unknown, number>) => [...m.values()].reduce((s, v) => s + v, 0);

describe('allocate (RG-01)', () => {
	it('не губи центове при деление на равно', () => {
		const r = allocate(1000, [['a', 1], ['b', 1], ['c', 1]]);
		expect([...r.values()]).toEqual([334, 333, 333]);
	});
	it('сборът е точен и при дробни тегла', () => {
		const w = [4.51, 3.32, 5.17, 2.13, 4.87].map((x, i) => [i, x] as const);
		for (const t of [1, 7, 791, 3500, 81074]) expect(sum(allocate(t, w))).toBe(t);
	});
	it('пропуска тегла 0', () => {
		expect(allocate(500, [['a', 0]]).size).toBe(0);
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

/** Малък вход: 4 имота, един вход. */
function tiny(fund: Book['settings']['fund'] = { method: 'off', amount: 0 }): Book {
	let b: Book | null = null;
	for (const { op } of setupOps({
		settings: { name: 'Тест', startMonth: '2026-12', openingCash: 10000, fund, minWage: MIN_WAGE },
		buildings: [{ name: 'Б', entrances: [{ name: 'А', from: 1, to: 4, floors: 2, firstFloor: 1 }] }]
	}))
		b = apply(b, op);
	const book = b!;
	const lift = book.categories.find((c) => c.name === 'Ток асансьор')!.id;
	book.units = book.units.map((u) => {
		if (u.number === '1') return { ...u, excludedFrom: [lift] };
		if (u.number === '2') return { ...u, residents: 4, kidsUnder6: 1, pets: 0 };
		if (u.number === '3') return { ...u, occupancy: 'empty', residents: 0 };
		return { ...u, exempt: { reason: 'Домоуправител' } };
	});
	return book;
}
const catId = (b: Book, name: string) => b.categories.find((c) => c.name === name)!.id;
const unitId = (b: Book, n: string) => b.units.find((u) => u.number === n)!.id;
function expense(b: Book, name: string, amount: number, extra: Partial<Expense> = {}): Expense {
	return { id: `x${name}${amount}`, month: '2026-12', categoryId: catId(b, name), amount, scope: { level: 'all' }, paid: { from: 'cash' }, ...extra };
}

describe('настройка (EF-02)', () => {
	it('създава сгради, входове, имоти по етажи и категории', () => {
		const items = setupOps({
			settings: { name: 'X', startMonth: '2027-01', openingCash: 0, fund: { method: 'off', amount: 0 }, minWage: MIN_WAGE },
			buildings: [
				{ name: 'А', entrances: [{ name: '1', from: 1, to: 100, floors: 10, firstFloor: 1 }, { name: '2', from: 101, to: 200, floors: 10, firstFloor: 1 }] }
			]
		});
		const book = replay(toEntries(items))!;
		expect(book.units).toHaveLength(200);
		expect(book.entrances).toHaveLength(2);
		expect(book.units[0].floor).toBe(1);
		expect(book.units[99].floor).toBe(10);
		expect(book.categories.length).toBeGreaterThan(3);
	});
});

describe('разпределение (RG-03…RG-06)', () => {
	it('по живущи: деца под 6 г. не се броят, празен = 1', () => {
		const b = tiny();
		expect(weightOf(b.units[1], 'perResident')).toBe(3);
		expect(weightOf(b.units[2], 'perResident')).toBe(1);
	});
	it('освободеният и изключеният не получават дял; сборът е точен', () => {
		const b = tiny();
		b.expenses = [expense(b, 'Ток асансьор', 1000), expense(b, 'Почистване', 1000)];
		const ch = chargesForMonth(b, '2026-12');
		expect(ch.some((c) => c.unitId === unitId(b, '4'))).toBe(false);
		expect(ch.some((c) => c.unitId === unitId(b, '1') && c.categoryId === catId(b, 'Ток асансьор'))).toBe(false);
		const clean = ch.filter((c) => c.categoryId === catId(b, 'Почистване'));
		expect(Object.fromEntries(clean.map((c) => [b.units.find((u) => u.id === c.unitId)!.number, c.amount]))).toEqual({ '1': 200, '2': 600, '3': 200 });
		expect(checks(b)).toEqual([]);
	});
	it('обхват „вход“ и филтър по вид имот', () => {
		const b = tiny();
		const garage = { ...newUnit(b.entrances[0].id, 'Г1', 0, 'garage') };
		b.units.push(garage);
		b.categories.push({ id: 'cg', name: 'Ток гаражи', method: 'equal', onlyKinds: ['garage'] });
		b.expenses = [{ ...expense(b, 'Други', 500), categoryId: 'cg' }];
		const ch = chargesForMonth(b, '2026-12');
		expect(ch).toHaveLength(1);
		expect(ch[0]).toMatchObject({ unitId: garage.id, amount: 500 });
	});
	it('разход без участници се отбелязва в проверките', () => {
		const b = tiny();
		b.categories.push({ id: 'cz', name: 'Нищо', method: 'equal', onlyUnits: ['няма'] });
		b.expenses = [{ ...expense(b, 'Други', 300), categoryId: 'cz' }];
		expect(checks(b)[0].text).toContain('няма участващи');
	});
});

describe('фонд „Ремонт“ (RG-07)', () => {
	it('фиксирана сума на имот, без освободения', () => {
		const b = tiny({ method: 'fixed', amount: 500 });
		const f = chargesForMonth(b, '2026-12').filter((c) => c.source === 'fund');
		expect(f).toHaveLength(3);
		expect(f.every((c) => c.amount === 500)).toBe(true);
	});
	it('законов минимум: 1% от МРЗ', () => {
		const b = tiny({ method: 'legalMin', amount: 0 });
		const f = chargesForMonth(b, '2026-12').filter((c) => c.source === 'fund');
		expect(f[0].amount).toBe(620);
	});
	it('по идеални части', () => {
		const b = tiny({ method: 'idealParts', amount: 1000 });
		b.units = b.units.map((u, i) => ({ ...u, idealPart: [20, 30, 50, 10][i] }));
		const f = chargesForMonth(b, '2026-12').filter((c) => c.source === 'fund');
		expect(f.map((c) => c.amount)).toEqual([200, 300, 500]);
		expect(fundBalance(b)).toBe(1000);
	});
});

describe('лична сметка и каса (RG-08…RG-12)', () => {
	it('червено веднага при дълг; освободен без дълг е „Освободен“', () => {
		const b = tiny();
		b.expenses = [expense(b, 'Ток общи части', 900)];
		const a = accounts(b);
		expect(a.get(unitId(b, '1'))).toMatchObject({ charged: 300, balance: -300, status: 'owes' });
		expect(a.get(unitId(b, '4'))?.status).toBe('exempt');
	});
	it('разход, платен от съсед: в негова полза, касата не намалява', () => {
		const b = tiny();
		b.expenses = [expense(b, 'Ток общи части', 900, { paid: { from: 'unit', unitId: unitId(b, '2') } })];
		expect(cashOnHand(b)).toBe(10000);
		expect(accounts(b).get(unitId(b, '2'))?.balance).toBe(900 - 300);
	});
	it('сторнирано плащане не влиза в касата', () => {
		const b = tiny();
		const p: Payment = { id: 'p1', unitId: unitId(b, '1'), date: '2026-12-05', amount: 2000, method: 'cash', receipt: 1 };
		let x = apply(b, { t: 'put', c: 'payments', r: p });
		expect(cashOnHand(x)).toBe(12000);
		x = apply(x, { t: 'reverse', id: 'p1', reason: 'грешен имот', at: '2026-12-06' });
		expect(cashOnHand(x)).toBe(10000);
		expect(nextReceipt(x)).toBe(2);
	});
	it('касата може да е отрицателна', () => {
		const b = tiny();
		b.expenses = [expense(b, 'Други', 15000)];
		expect(cashOnHand(b)).toBe(-5000);
	});
});

describe('приключване (RG-15, RG-16)', () => {
	it('приключеният месец е заключен и дяловете му не се менят', () => {
		const b0 = tiny();
		b0.expenses = [expense(b0, 'Почистване', 1000)];
		const charges = chargesForMonth(b0, '2026-12');
		const closeOp: Op = { t: 'close', month: '2026-12', at: '2027-01-02', charges };
		expect(check(b0, closeOp)).toBeNull();
		let b = apply(b0, closeOp);
		const before = accounts(b, allCharges(b, '2026-12')).get(unitId(b, '2'))!.charged;
		b = apply(b, { t: 'put', c: 'units', r: { ...b.units[1], residents: 1, kidsUnder6: 0 } });
		expect(accounts(b, allCharges(b, '2026-12')).get(unitId(b, '2'))!.charged).toBe(before);
		expect(check(b, { t: 'put', c: 'expenses', r: expense(b, 'Други', 100) })).toContain('приключен');
		expect(check(b, { t: 'del', c: 'expenses', id: b.expenses[0].id, reason: 'x' })).toContain('приключен');
	});
	it('месеците се приключват поред', () => {
		const b = { ...tiny(), settings: { ...tiny().settings, startMonth: '2026-10' } };
		expect(check(b, { t: 'close', month: '2026-12', at: '', charges: [] })).toContain('2026-10');
	});
	it('плащане не се изтрива и не се променя', () => {
		const b = tiny();
		const p: Payment = { id: 'p1', unitId: unitId(b, '1'), date: '2026-12-05', amount: 100, method: 'cash', receipt: 1 };
		const x = apply(b, { t: 'put', c: 'payments', r: p });
		expect(check(x, { t: 'del', c: 'payments', id: 'p1' })).toContain('сторнира');
		expect(check(x, { t: 'put', c: 'payments', r: { ...p, amount: 50 } })).toContain('сторнира');
	});
});

describe('архив (RG-19)', () => {
	it('историята възстановява книгата едно към едно', () => {
		const entries = toEntries(setupOps({
			settings: { name: 'Т', startMonth: '2027-01', openingCash: 0, fund: { method: 'off', amount: 0 }, minWage: MIN_WAGE },
			buildings: [{ name: 'Б', entrances: [{ name: 'А', from: 1, to: 5, floors: 1, firstFloor: 1 }] }]
		}));
		const json = JSON.parse(JSON.stringify(entries));
		expect(replay(json)).toEqual(replay(entries));
	});
});

describe('демо данни', () => {
	it('всичко се връзва', () => {
		const s = summarize(demoBook);
		expect(checks(demoBook)).toEqual([]);
		const spent = demoBook.expenses.filter((e) => e.paid.from !== 'unit').reduce((t, e) => t + e.amount, 0);
		const paid = demoBook.payments.reduce((t, p) => t + p.amount, 0);
		expect(s.cash).toBe(demoBook.settings.openingCash + paid - spent);
		expect(monthRange('2026-10', '2026-12')).toHaveLength(3);
	});
});
