import { describe, expect, it } from 'vitest';
import { replay, type Op } from '../core/ops.ts';
import { newUnit, toEntries } from '../core/setup.ts';
import type { Unit } from '../core/types.ts';
import { attach, detach, extract } from './people.ts';

const unit: Unit = { ...newUnit('e', '7', 1), id: 'u7', contact: { name: 'Измислено Име', phone: ' 0000 ', email: '' } };
const put = (r: Unit): { op: Op; text: string } => ({ op: { t: 'put', c: 'units', r }, text: 'Имот 7' });

describe('личните данни са извън историята (RG-41)', () => {
	it('операцията няма име и телефон, книгата за показване ги има', () => {
		const { items, people } = detach([put(unit)]);
		expect(JSON.stringify(items)).not.toContain('Измислено');
		expect(people).toEqual({ u7: { name: 'Измислено Име', phone: '0000' } });
		const init: Op = { t: 'init', settings: { name: 'Т', startMonth: '2027-01', openingCash: 0, fund: { method: 'off', amount: 0 }, minWage: {} } };
		const book = attach(replay(toEntries([{ op: init, text: '' }, ...items])), people)!;
		expect(book.units[0].contact?.name).toBe('Измислено Име');
	});
	it('изтрит контакт изчезва навсякъде; изтрит имот — също', () => {
		const { people } = detach([put(unit)]);
		expect(detach([put({ ...unit, contact: { name: '', phone: '' } })], people).people).toEqual({});
		expect(detach([{ op: { t: 'del', c: 'units', id: 'u7' }, text: '' }], people).people).toEqual({});
	});
	it('стара история се почиства, а бившият собственик остава видим', () => {
		const change: Op = { t: 'put', c: 'ownerChanges', r: { id: 'o1', unitId: 'u7', date: '2027-01-05', mode: 'keep', balance: 0, formerName: 'Стар Собственик' } };
		const old = toEntries([put(unit), { op: change, text: 'Смяна' }, put({ ...unit, contact: { name: 'Нов Собственик' } })]);
		const { entries, people } = extract(old);
		expect(JSON.stringify(entries)).not.toMatch(/Собственик|Измислено/);
		expect(people).toEqual({ o1: { name: 'Стар Собственик' }, u7: { name: 'Нов Собственик' } });
		expect(entries.map((e) => [e.n, e.text])).toEqual(old.map((e) => [e.n, e.text]));
	});
});
