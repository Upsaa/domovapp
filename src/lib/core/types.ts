import type { Cents } from './money';

export type UnitId = string;
export type CategoryId = string;
/** Месец във вида "2026-12". */
export type Month = string;

export type UnitKind = 'apartment' | 'shop' | 'garage' | 'storage' | 'other';
export type Occupancy = 'occupied' | 'empty' | 'unknown';

/** Самостоятелен обект: апартамент, магазин, гараж… */
export interface Unit {
	id: UnitId;
	/** Както го виждат хората: „Ап. 7“. */
	label: string;
	floor: number;
	kind: UnitKind;
	areaM2: number;
	/** Идеални части от общите части като дроб: 0.0451 = 4,51 %. */
	idealPart: number;
	/** Живущи, които се броят по ЗУЕС чл. 51 (без деца до 6 г.). */
	residents: number;
	pets: number;
	occupancy: Occupancy;
	/** Освободен от вноски. Делът му се поема от останалите имоти. */
	exempt?: { reason: string; basis?: string };
	/** Категории, от които имотът е изключен (напр. ток за асансьор за първи етаж). */
	excludedFrom?: CategoryId[];
}

/** Как се разпределя един разход между имотите. */
export type Rule =
	| { type: 'equal' } // по равно на имот
	| { type: 'perResident' } // по брой живущи (ЗУЕС чл. 51)
	| { type: 'idealParts' } // по идеални части (ЗУЕС чл. 48, ремонти)
	| { type: 'selected'; units: UnitId[] } // само избрани имоти, по равно
	| { type: 'none' }; // не се разпределя, плаща се от касата

export interface Category {
	id: CategoryId;
	name: string;
	rule: Rule;
}

/** Сметка или разход на входа за даден месец. */
export interface Expense {
	id: string;
	month: Month;
	categoryId: CategoryId;
	amount: Cents;
	note?: string;
}

/** Пари, които имот е дал в касата. */
export interface Payment {
	id: string;
	unitId: UnitId;
	/** "2026-12-05" */
	date: string;
	amount: Cents;
	method: 'cash' | 'bank';
	note?: string;
}

/** Делът на един имот от един разход. Изчислява се, не се въвежда ръчно. */
export interface Charge {
	unitId: UnitId;
	expenseId: string;
	month: Month;
	categoryId: CategoryId;
	amount: Cents;
}

/** Цялата домова книга на един вход. */
export interface Book {
	name: string;
	units: Unit[];
	categories: Category[];
	expenses: Expense[];
	payments: Payment[];
	/** Пренесено от минали години по имот: + е платено напред, − е дълг. */
	opening: Record<UnitId, Cents>;
	/** Пари в касата в началото на периода. */
	openingCash: Cents;
}
