/** Създаване на нова етажна собственост от отговорите в съветника (EF-02). */
import { newId, type Entry, type Op } from './ops.ts';
import type { Category, Settings, Unit, UnitKind } from './types.ts';

export interface EntranceInput {
	name: string;
	/** Номер на първия имот. */
	from: number;
	/** Номер на последния имот. */
	to: number;
	/** Брой етажи с имоти. */
	floors: number;
	/** Етажът на първия имот (обикновено 1). */
	firstFloor: number;
}

export interface BuildingInput {
	name: string;
	entrances: EntranceInput[];
}

export interface SetupInput {
	settings: Settings;
	buildings: BuildingInput[];
}

export const DEFAULT_CATEGORIES: Array<Omit<Category, 'id'>> = [
	{ name: 'Ток общи части', method: 'equal' },
	{ name: 'Ток асансьор', method: 'equal' },
	{ name: 'Поддръжка на асансьора', method: 'equal' },
	{ name: 'Почистване', method: 'perResident' },
	{ name: 'Ремонти', method: 'idealParts' },
	{ name: 'Други', method: 'equal' }
];

/** 2026: 620,20 € (ЗУЕС чл. 50 изисква минимум 1% от МРЗ за фонда). */
export const MIN_WAGE: Record<string, number> = { '2026': 62020 };

export function newUnit(entranceId: string, number: string, floor: number, kind: UnitKind = 'apartment'): Unit {
	return {
		id: newId('u'),
		entranceId,
		number,
		kind,
		floor,
		residents: 1,
		kidsUnder6: 0,
		pets: 0,
		occupancy: 'occupied',
		participates: true,
		opening: 0
	};
}

export function setupOps(input: SetupInput): Array<{ op: Op; text: string }> {
	const out: Array<{ op: Op; text: string }> = [];
	out.push({ op: { t: 'init', settings: input.settings }, text: `Създадена е етажната собственост „${input.settings.name}“` });
	for (const b of input.buildings) {
		const buildingId = newId('b');
		out.push({ op: { t: 'put', c: 'buildings', r: { id: buildingId, name: b.name } }, text: `Сграда „${b.name}“` });
		for (const e of b.entrances) {
			const entranceId = newId('e');
			out.push({ op: { t: 'put', c: 'entrances', r: { id: entranceId, buildingId, name: e.name } }, text: `Вход „${e.name}“` });
			const count = Math.max(0, e.to - e.from + 1);
			const perFloor = Math.max(1, Math.ceil(count / Math.max(1, e.floors)));
			for (let i = 0; i < count; i++) {
				const unit = newUnit(entranceId, String(e.from + i), e.firstFloor + Math.floor(i / perFloor));
				out.push({ op: { t: 'put', c: 'units', r: unit }, text: `Имот ${unit.number}` });
			}
		}
	}
	for (const c of DEFAULT_CATEGORIES) {
		out.push({ op: { t: 'put', c: 'categories', r: { id: newId('c'), ...c } }, text: `Категория „${c.name}“` });
	}
	return out;
}

/** Превръща операции в записи в историята с номер и време. */
export function toEntries(items: Array<{ op: Op; text: string }>, start = 1, at = new Date().toISOString()): Entry[] {
	return items.map((x, i) => ({ n: start + i, at, text: x.text, op: x.op }));
}
