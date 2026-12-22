import type { FundMethod, Method, Occupancy, UnitKind } from '../core/types.ts';
import type { Status } from '../core/ledger.ts';

export const KIND: Record<UnitKind, string> = {
	apartment: 'Апартамент',
	shop: 'Магазин',
	office: 'Офис',
	studio: 'Ателие',
	garage: 'Гараж',
	parking: 'Паркомясто',
	storage: 'Мазе / склад',
	other: 'Друго'
};

export const METHOD: Record<Method, string> = {
	equal: 'По равно на имот',
	perResident: 'По брой живущи',
	idealParts: 'По идеални части',
	none: 'Не се разпределя (от касата)'
};

export const OCCUPANCY: Record<Occupancy, string> = {
	occupied: 'Обитаван',
	empty: 'Необитаван',
	unknown: 'Не се знае'
};

export const FUND: Record<FundMethod, string> = {
	off: 'Без фонд „Ремонт“',
	fixed: 'Фиксирана сума на имот на месец',
	idealParts: 'Обща сума на месец, по идеални части',
	legalMin: 'Законовият минимум: 1% от минималната заплата на имот'
};

export const COLLECT: Record<'included' | 'separate', string> = {
	included: 'Включен е в това, което имотът внася',
	separate: 'Събира се отделно и има своя сметка'
};

export const STATUS_TEXT: Record<Status, string> = { paid: 'Платено', owes: 'Дължи', exempt: 'Освободен' };
export const STATUS_SIGN: Record<Status, string> = { paid: '✓', owes: '!', exempt: '—' };

/** Дата като "5.12.2026". */
export const dateBg = (iso: string) => new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString('bg-BG');
export { todayIso } from '../core/months.ts';

/** Имената на месеците: MONTH_NAMES[6] = "юни". */
export const MONTH_NAMES = ['', 'януари', 'февруари', 'март', 'април', 'май', 'юни', 'юли', 'август', 'септември', 'октомври', 'ноември', 'декември'];

export const ANNUAL_TEXT: Record<'paid' | 'pending' | 'late', string> = {
	paid: 'Годишната вноска е внесена',
	pending: 'Годишната вноска предстои',
	late: 'Годишната вноска не е внесена'
};

/** Евро като текст за поле: 7000 → "70,00". */
export const eurInput = (c: number) => (c ? (c / 100).toLocaleString('bg-BG', { minimumFractionDigits: 2 }) : '');

/** Етажи като текст: [0, 1] → "0, 1". */
export const floorsText = (f?: number[]) => (f ?? []).join(', ');
/** "1" или "0, 1" → числа; null, ако не са числа. */
export function parseFloors(text: string): number[] | null {
	const parts = text.split(/[,;\s]+/).filter(Boolean);
	const nums = parts.map(Number);
	return nums.every((n) => Number.isInteger(n) && n >= -5 && n <= 99) ? [...new Set(nums)] : null;
}

/** Видовете имоти, които ги има, в обичайния ред. */
export const kindsIn = (units: Array<{ kind: UnitKind }>) => (Object.keys(KIND) as UnitKind[]).filter((k) => units.some((u) => u.kind === k));
