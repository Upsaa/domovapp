import type { Cents } from './money.ts';

/** Месец във вида "2026-12". */
export type Month = string;

export type UnitKind =
	| 'apartment'
	| 'shop'
	| 'office'
	| 'studio'
	| 'garage'
	| 'parking'
	| 'storage'
	| 'other';

export type Occupancy = 'occupied' | 'empty' | 'unknown';

export interface Building {
	id: string;
	name: string;
}

export interface Entrance {
	id: string;
	buildingId: string;
	name: string;
}

/** Самостоятелен обект: апартамент, магазин, гараж… */
export interface Unit {
	id: string;
	entranceId: string;
	/** Както го пишат хората: "7", "7А", "Г3". */
	number: string;
	kind: UnitKind;
	floor: number;
	areaM2?: number;
	/** Идеални части в проценти: 4.51 значи 4,51 %. */
	idealPart?: number;
	/** Всички, които живеят в имота. */
	residents: number;
	/** От тях деца под 6 г. — не се броят (ЗУЕС чл. 51). */
	kidsUnder6: number;
	/** Животни, които се извеждат навън — броят се като обитатели. */
	pets: number;
	occupancy: Occupancy;
	/** Участва ли в общите разходи и във фонд „Ремонт“. */
	participates: boolean;
	/** Освободен от всички вноски (RG-06). */
	exempt?: { reason: string };
	/** Категории, от които имотът е изключен. */
	excludedFrom?: string[];
	/** Пренесено при старта: + платено напред, − дълг. */
	opening: Cents;
	/** Контакт по желание. Пази се само на устройството. */
	contact?: { name?: string; phone?: string; email?: string };
}

export type Method = 'equal' | 'perResident' | 'idealParts' | 'none';

export interface Category {
	id: string;
	name: string;
	method: Method;
	/** Само за тези видове имоти (напр. ток гаражи → само гаражи). */
	onlyKinds?: UnitKind[];
	/** Само за тези имоти. */
	onlyUnits?: string[];
}

export type Scope =
	| { level: 'all' }
	| { level: 'building'; id: string }
	| { level: 'entrance'; id: string };

export type PaidFrom = { from: 'cash' } | { from: 'fund' } | { from: 'unit'; unitId: string };

/** Сметка на входа. Записва се към месеца, в който е излязла (RG-02). */
export interface Expense {
	id: string;
	month: Month;
	categoryId: string;
	amount: Cents;
	scope: Scope;
	/** Само за сведение: „15.11–14.12“. */
	period?: string;
	note?: string;
	paid: PaidFrom;
}

export interface Payment {
	id: string;
	unitId: string;
	/** "2026-12-05" */
	date: string;
	amount: Cents;
	method: 'cash' | 'bank';
	note?: string;
	/** Пореден номер на разписка (RG-13). */
	receipt: number;
	reversed?: { reason: string; at: string };
}

export type FundMethod = 'off' | 'fixed' | 'idealParts' | 'legalMin';

export interface FundSettings {
	method: FundMethod;
	/** fixed: сума на имот на месец; idealParts: обща сума на месец. */
	amount: Cents;
}

export interface Settings {
	name: string;
	address?: string;
	/** Първият месец, воден в Domovapp. */
	startMonth: Month;
	/** Пари в касата към началото. */
	openingCash: Cents;
	fund: FundSettings;
	/** Минимална работна заплата по години, в центове. */
	minWage: Record<string, Cents>;
}

/** Дял на един имот: от разход или вноска за фонда. */
export interface Charge {
	unitId: string;
	month: Month;
	source: 'expense' | 'fund';
	expenseId?: string;
	categoryId?: string;
	amount: Cents;
	/** „Как е изчислено“: тегло на имота, сбор на теглата, разпределена сума. */
	weight: number;
	totalWeight: number;
	base: Cents;
}

export interface Closure {
	month: Month;
	at: string;
	/** Дяловете, замразени при приключването (RG-15). */
	charges: Charge[];
}

/** Цялата домова книга на една етажна собственост. */
export interface Book {
	settings: Settings;
	buildings: Building[];
	entrances: Entrance[];
	units: Unit[];
	categories: Category[];
	expenses: Expense[];
	payments: Payment[];
	closures: Closure[];
}
