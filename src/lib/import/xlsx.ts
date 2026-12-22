/**
 * Малък четец на .xlsx: само стойностите в клетките, без формули и оформление.
 * Работи изцяло в браузъра — файлът не напуска устройството.
 */
import { strFromU8, unzipSync } from 'fflate';

export type Cell = null | string | number | boolean | { date: string } | { percent: number } | { error: string };

export interface Sheet {
	name: string;
	/** rows[0] е ред 1 в Excel. */
	rows: Cell[][];
}

const MAX_BYTES = 80_000_000;
const MAX_ROWS = 20_000;
const MAX_COLS = 100;

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function unescapeXml(s: string): string {
	return s
		.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (all, e: string) => {
			if (e[0] !== '#') return ENT[e] ?? all;
			const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1));
			return code <= 0x10ffff ? String.fromCodePoint(code) : all;
		})
		.replace(/_x([0-9A-F]{4})_/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
}

function attrs(tag: string): Record<string, string> {
	const out: Record<string, string> = {};
	for (const m of tag.matchAll(/([\w:]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) out[m[1]] = unescapeXml(m[2] ?? m[3] ?? '');
	return out;
}

/** Всички елементи с това име: атрибути и съдържание. Не е за вложени елементи с едно име. */
function* elements(xml: string, name: string): Generator<{ a: Record<string, string>; body: string }> {
	const re = new RegExp(`<(?:\\w+:)?${name}(\\s[^>]*?)?(?:/>|>([\\s\\S]*?)</(?:\\w+:)?${name}>)`, 'g');
	for (const m of xml.matchAll(re)) yield { a: attrs(m[1] ?? ''), body: m[2] ?? '' };
}

function textOf(xml: string): string {
	let s = '';
	for (const t of elements(xml.replace(/<(?:\w+:)?rPh[\s>][\s\S]*?<\/(?:\w+:)?rPh>/g, ''), 't')) s += unescapeXml(t.body);
	return s;
}

type Format = 'date' | 'percent' | undefined;

function formatKind(id: number, code: string | undefined): Format {
	if (id === 9 || id === 10) return 'percent';
	if ((id >= 14 && id <= 17) || id === 22 || (id >= 27 && id <= 36) || (id >= 50 && id <= 58)) return 'date';
	if (!code) return undefined;
	const bare = code.replace(/"[^"]*"|\\.|\[[^\]]*\]|_./g, '');
	if (bare.includes('%')) return 'percent';
	return /[dy]|m{3,}/i.test(bare) && !/general/i.test(bare) ? 'date' : undefined;
}

function styleKinds(xml: string): Format[] {
	const codes = new Map<number, string>();
	for (const f of elements(xml, 'numFmt')) codes.set(Number(f.a.numFmtId), f.a.formatCode ?? '');
	const body = xml.match(/<(?:\w+:)?cellXfs[\s>][\s\S]*?<\/(?:\w+:)?cellXfs>/)?.[0] ?? '';
	// Само началните тагове: xf може да е самозатварящ се или с вложено подравняване.
	return [...body.matchAll(/<(?:\w+:)?xf(\s[^>]*)>/g)].map((m) => {
		const id = Number(attrs(m[1]).numFmtId ?? 0);
		return formatKind(id, codes.get(id));
	});
}

function serialToDate(serial: number, d1904: boolean): string | null {
	// Дните в Excel се броят от 30.12.1899 (или от 1.1.1904 в стари файлове от Mac).
	const days = Math.floor(serial) + (d1904 ? 1462 : 0);
	if (days < 61 || days > 2_958_465) return null;
	return new Date(Date.UTC(1899, 11, 30) + days * 864e5).toISOString().slice(0, 10);
}

function colIndex(ref: string): number {
	let n = 0;
	for (const ch of ref) {
		const c = ch.charCodeAt(0);
		if (c < 65 || c > 90) break;
		n = n * 26 + c - 64;
	}
	return n - 1;
}

export function readXlsx(data: Uint8Array): Sheet[] {
	const bad = () => new Error('Файлът не е Excel файл (.xlsx). Ако е .xls, .ods или .csv, запишете го като .xlsx.');
	if (data[0] !== 0x50 || data[1] !== 0x4b) throw bad();
	let files: Record<string, Uint8Array>;
	let size = 0;
	try {
		files = unzipSync(data, {
			filter: (f) => {
				if (!/\.(xml|rels)$/i.test(f.name)) return false;
				size += f.originalSize;
				if (size > MAX_BYTES) throw new Error('big');
				return true;
			}
		});
	} catch (e) {
		throw (e as Error).message === 'big' ? new Error('Файлът е твърде голям.') : bad();
	}
	const read = (path: string) => (files[path] ? strFromU8(files[path]) : '');
	const wb = read('xl/workbook.xml');
	if (!wb) throw bad();

	const d1904 = /<(?:\w+:)?workbookPr\s[^>]*date1904\s*=\s*["'](1|true)["']/.test(wb);
	const rels = new Map<string, string>();
	for (const r of elements(read('xl/_rels/workbook.xml.rels'), 'Relationship')) {
		const t = r.a.Target ?? '';
		rels.set(r.a.Id, t.startsWith('/') ? t.slice(1) : `xl/${t}`);
	}
	const shared = [...elements(read('xl/sharedStrings.xml'), 'si')].map((s) => textOf(s.body));
	const kinds = styleKinds(read('xl/styles.xml'));

	const cell = (a: Record<string, string>, body: string): Cell => {
		if (a.t === 'inlineStr') return textOf(body) || null;
		const raw = elements(body, 'v').next().value?.body;
		if (raw === undefined || raw === '') return null;
		if (a.t === 's') return shared[Number(raw)] || null;
		if (a.t === 'str') return unescapeXml(raw) || null;
		if (a.t === 'b') return raw === '1';
		if (a.t === 'e') return { error: unescapeXml(raw) };
		if (a.t === 'd') return { date: raw.slice(0, 10) };
		const n = Number(raw);
		if (!Number.isFinite(n)) return raw;
		const kind = kinds[Number(a.s ?? 0)];
		if (kind === 'percent') return { percent: Math.round(n * 1e10) / 1e8 };
		if (kind === 'date') {
			const date = serialToDate(n, d1904);
			if (date) return { date };
		}
		return n;
	};

	const out: Sheet[] = [];
	for (const s of elements(wb, 'sheet')) {
		const id = Object.entries(s.a).find(([k]) => /:id$/.test(k))?.[1] ?? '';
		const xml = read(rels.get(id) ?? '');
		const rows: Cell[][] = [];
		let next = 0;
		for (const r of elements(xml, 'row')) {
			const i = r.a.r ? Number(r.a.r) - 1 : next;
			next = i + 1;
			if (!(i >= 0 && i < MAX_ROWS)) continue;
			const line: Cell[] = [];
			let c = 0;
			for (const x of elements(r.body, 'c')) {
				if (x.a.r) c = colIndex(x.a.r);
				if (c >= 0 && c < MAX_COLS) line[c] = cell(x.a, x.body);
				c++;
			}
			rows[i] = Array.from(line, (v) => v ?? null);
		}
		out.push({ name: s.a.name ?? '', rows: Array.from(rows, (r) => r ?? []) });
	}
	return out;
}
