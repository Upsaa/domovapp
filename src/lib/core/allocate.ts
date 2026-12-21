import type { Cents } from './money';

/**
 * Разпределя сума по тегла по метода на най-големия остатък.
 *
 * - Сборът на дяловете е винаги точно равен на сумата: не се губи и не се добавя нито цент.
 * - Всеки дял е или закръгленият надолу точен дял, или с 1 цент повече.
 * - При равни остатъци предимство има по-ранният в списъка, така резултатът е повторим.
 * - Тегла 0 или по-малко не получават нищо. Ако няма никой с тегло, връща празен резултат
 *   и решението какво да стане с разхода остава за извикващия.
 */
export function allocate<K>(
	total: Cents,
	weights: ReadonlyArray<readonly [K, number]>
): Map<K, Cents> {
	if (!Number.isInteger(total)) {
		throw new Error('Сумата трябва да е в цели центове');
	}
	const active = weights.filter(([, w]) => Number.isFinite(w) && w > 0);
	const sum = active.reduce((s, [, w]) => s + w, 0);
	const out = new Map<K, Cents>();
	if (sum === 0) return out;

	const sign = total < 0 ? -1 : 1;
	const abs = Math.abs(total);
	const parts = active.map(([key, w], index) => {
		const exact = (abs * w) / sum;
		const base = Math.floor(exact + 1e-9);
		return { key, index, base, rest: exact - base };
	});

	let left = abs - parts.reduce((s, p) => s + p.base, 0);
	const byRest = [...parts].sort((a, b) => b.rest - a.rest || a.index - b.index);
	for (const p of byRest) {
		if (left <= 0) break;
		p.base += 1;
		left -= 1;
	}

	for (const p of parts) out.set(p.key, sign * p.base);
	return out;
}
