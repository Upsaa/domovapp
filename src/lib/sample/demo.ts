/**
 * Измислен вход за демонстрация и тестове.
 * Тук никога не се слагат реални имена, телефони или имейли.
 */
import { cents } from '../core/money.ts';
import type { Book, Expense, Payment, Unit } from '../core/types.ts';

const areas = [68.4, 82.1, 55.7, 68.4, 82.1, 55.7, 68.4, 82.1, 55.7, 68.4, 82.1, 55.7];
const residents = [2, 3, 1, 4, 2, 0, 2, 3, 1, 2, 1, 2];
const totalArea = areas.reduce((s, a) => s + a, 0);

const units: Unit[] = areas.map((area, i) => {
	const n = i + 1;
	const floor = Math.floor(i / 3) + 1;
	return {
		id: String(n),
		label: `Ап. ${n}`,
		floor,
		kind: 'apartment',
		areaM2: area,
		idealPart: area / totalArea,
		residents: residents[i],
		pets: n === 5 ? 1 : 0,
		occupancy: residents[i] === 0 ? 'empty' : 'occupied',
		// Първи етаж не ползва асансьора.
		excludedFrom: floor === 1 ? ['lift-power', 'lift-service'] : undefined,
		exempt:
			n === 12
				? { reason: 'Домоуправител — освободен вместо възнаграждение', basis: 'Решение на ОС' }
				: undefined
	};
});

const months = ['2026-10', '2026-11', '2026-12'];
const monthly: Array<[string, number[]]> = [
	['stairs-power', [6.85, 7.4, 7.91]],
	['lift-power', [8.12, 8.3, 8.77]],
	['lift-service', [35, 35, 35]],
	['cleaning', [40, 40, 40]]
];

const expenses: Expense[] = [];
for (const [categoryId, amounts] of monthly) {
	amounts.forEach((eur, i) => {
		expenses.push({ id: `${categoryId}-${months[i]}`, month: months[i], categoryId, amount: cents(eur) });
	});
}
expenses.push({ id: 'door-2026-11', month: '2026-11', categoryId: 'repair', amount: cents(186), note: 'Нова брава и пружина на входната врата' });

// Кой колко е платил през тримесечието (в евро). Липсващите не са плащали.
const paid: Record<string, number> = { '1': 40, '2': 60, '3': 30, '4': 70, '6': 35, '7': 60, '8': 25, '10': 60, '11': 50 };
const payments: Payment[] = Object.entries(paid).map(([unitId, eur], i) => ({
	id: `p${i + 1}`,
	unitId,
	date: `2026-12-${String(3 + i).padStart(2, '0')}`,
	amount: cents(eur),
	method: i % 3 === 0 ? 'bank' : 'cash'
}));

export const demoBook: Book = {
	name: 'бл. 7, вх. Б (демо)',
	units,
	categories: [
		{ id: 'stairs-power', name: 'Ток стълбище', rule: { type: 'equal' } },
		{ id: 'lift-power', name: 'Ток асансьор', rule: { type: 'equal' } },
		{ id: 'lift-service', name: 'Поддръжка на асансьора', rule: { type: 'equal' } },
		{ id: 'cleaning', name: 'Почистване', rule: { type: 'perResident' } },
		{ id: 'repair', name: 'Ремонти', rule: { type: 'idealParts' } }
	],
	expenses,
	payments,
	opening: { '5': cents(-12.5), '9': cents(8), '3': cents(-20) },
	openingCash: cents(214.6)
};
