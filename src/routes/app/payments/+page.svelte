<script lang="ts">
	import { page } from '$app/state';
	import { annualStatus } from '#lib/core/ledger.ts';
	import { formatEur, parseEur } from '#lib/core/money.ts';
	import { monthOf } from '#lib/core/months.ts';
	import { holderOrFirst, holdersOf, isClosed, newId, nextReceipt, type Op } from '#lib/core/ops.ts';
	import type { Payment, Transfer } from '#lib/core/types.ts';
	import { store } from '#lib/store/book.svelte.ts';
	import { dateBg, todayIso } from '#lib/ui/labels.ts';

	const book = $derived(store.book!);
	const s = $derived(store.sum!);
	const holders = $derived(holdersOf(book.settings));
	const holderName = (id?: string) => holders.find((h) => h.id === holderOrFirst(book.settings, id))?.name ?? '';

	// Ново плащане: един или няколко имота на една разписка (RG-22).
	let lines = $state([{ unitId: page.url.searchParams.get('unit') ?? '', amount: '' }]);
	let date = $state(todayIso());
	let method = $state<'cash' | 'bank'>('cash');
	let holder = $state('');
	let note = $state('');
	let err = $state('');
	let receipt = $state<Payment[] | null>(null);
	let q = $state('');

	const unit = (id: string) => book.units.find((u) => u.id === id);
	const label = (id: string) => {
		const u = unit(id);
		if (!u) return '';
		const e = book.entrances.find((x) => x.id === u.entranceId);
		return book.entrances.length > 1 ? `${u.number} (вх. ${e?.name})` : u.number;
	};
	const year = $derived(Number(date.slice(0, 4)) || new Date().getFullYear());
	const balOf = (id: string) => s.accounts.get(id)?.balance ?? 0;
	const annualText = (id: string) => {
		const u = unit(id);
		const an = u ? annualStatus(book, u, year, todayIso()) : null;
		return an && an.state !== 'none' ? `Годишна вноска ${an.year}: внесени ${formatEur(an.paid)} от ${formatEur(an.expected)}` : '';
	};

	/** Плащанията, групирани по разписка; най-новите първи. */
	const receipts = $derived.by(() => {
		const map = new Map<number, Payment[]>();
		for (const p of book.payments) map.set(p.receipt, [...(map.get(p.receipt) ?? []), p]);
		return [...map.entries()]
			.sort(([a], [b]) => b - a)
			.map(([no, ps]) => ({ no, ps, total: ps.reduce((t, p) => t + p.amount, 0), reversed: ps.every((p) => p.reversed) }))
			.filter((r) => !q || String(r.no) === q.trim() || r.ps.some((p) => label(p.unitId).includes(q.trim())));
	});

	async function add(e: SubmitEvent) {
		e.preventDefault();
		err = '';
		receipt = null;
		const filled = lines.filter((l) => l.unitId || l.amount);
		if (!filled.length || filled.some((l) => !l.unitId)) return (err = 'Изберете имот на всеки ред.');
		if (new Set(filled.map((l) => l.unitId)).size !== filled.length) return (err = 'Един имот е избран два пъти.');
		const no = nextReceipt(book);
		const h = holders.length > 1 ? holder || holders[0].id : undefined;
		const recs: Payment[] = [];
		try {
			for (const l of filled) recs.push({ id: newId('p'), unitId: l.unitId, date, amount: parseEur(l.amount), method, note: note.trim() || undefined, receipt: no, holder: h });
		} catch (x) {
			return (err = (x as Error).message);
		}
		const res = await store.run(
			recs.map((r) => ({ op: { t: 'put', c: 'payments', r } as Op, text: `Плащане № ${no}: имот ${label(r.unitId)}, ${formatEur(r.amount)}${h ? `, прибрал ${holderName(h)}` : ''}` }))
		);
		if (res) return (err = res);
		receipt = recs;
		lines = [{ unitId: '', amount: '' }];
		note = '';
	}

	async function reverse(no: number, ps: Payment[]) {
		const open = ps.filter((p) => !p.reversed);
		const reason = prompt(`Сторно на разписка № ${no} (${formatEur(open.reduce((t, p) => t + p.amount, 0))}). Причина:`);
		if (!reason) return;
		const at = new Date().toISOString();
		const res = await store.run(open.map((p) => ({ op: { t: 'reverse', id: p.id, reason, at } as Op, text: `Сторно на разписка № ${no}, имот ${label(p.unitId)}: ${reason}` })));
		if (res) err = res;
	}

	// Предаване на пари между домоуправител и касиер (RG-20).
	let tFrom = $state('');
	let tTo = $state('');
	let tAmount = $state('');
	let tDate = $state(todayIso());
	let tNote = $state('');
	let tErr = $state('');
	async function transfer(e: SubmitEvent) {
		e.preventDefault();
		tErr = '';
		const from = tFrom || holders[0].id;
		const to = tTo || holders.find((h) => h.id !== from)!.id;
		let amount = 0;
		try {
			amount = parseEur(tAmount);
		} catch (x) {
			return (tErr = (x as Error).message);
		}
		const r: Transfer = { id: newId('t'), date: tDate, from, to, amount, note: tNote.trim() || undefined };
		const res = await store.run([{ op: { t: 'put', c: 'transfers', r }, text: `Предадени ${formatEur(amount)} от ${holderName(from)} на ${holderName(to)}` }]);
		if (res) return (tErr = res);
		tAmount = tNote = '';
	}
	async function delTransfer(t: Transfer) {
		const reason = prompt(`Защо изтривате предаването на ${formatEur(t.amount)}?`);
		if (!reason) return;
		const res = await store.run([{ op: { t: 'del', c: 'transfers', id: t.id, reason }, text: `Изтрито предаване ${formatEur(t.amount)} (${reason})` }]);
		if (res) tErr = res;
	}
</script>

<svelte:head><title>Плащания — Domovapp</title></svelte:head>

<div class="grid">
	<section class="card stack">
		<h1 class="title">Ново плащане</h1>
		<form class="stack" onsubmit={add}>
			{#each lines as l, i (i)}
				<div class="line">
					<div class="fields">
						<label class="field">Имот
							<select bind:value={l.unitId}>
								<option value="" disabled>Изберете имот</option>
								{#each book.entrances as en (en.id)}
									<optgroup label={book.entrances.length > 1 ? `Вход ${en.name}` : 'Имоти'}>
										{#each book.units.filter((u) => u.entranceId === en.id) as u (u.id)}
											<option value={u.id}>{u.number}{u.contact?.name ? `, ${u.contact.name}` : ''} ({formatEur(s.accounts.get(u.id)?.balance ?? 0, { sign: true })})</option>
										{/each}
									</optgroup>
								{/each}
							</select>
						</label>
						<label class="field">Сума (€)<input inputmode="decimal" bind:value={l.amount} placeholder="35,00" required /></label>
						{#if lines.length > 1}<button type="button" class="btn small rm" onclick={() => lines.splice(i, 1)} aria-label="Махни реда">Махни</button>{/if}
					</div>
					{#if l.unitId}
						<p class="small hint">
							<span class={balOf(l.unitId) < 0 ? 'due' : 'ok'}>{balOf(l.unitId) < 0 ? `Дължи ${formatEur(-balOf(l.unitId))}` : `Платено, напред с ${formatEur(balOf(l.unitId))}`}</span>
							{#if annualText(l.unitId)}<span class="muted"> · {annualText(l.unitId)}</span>{/if}
						</p>
					{/if}
				</div>
			{/each}
			<div><button type="button" class="btn small" onclick={() => lines.push({ unitId: '', amount: '' })}>+ Още имот на същата разписка</button></div>
			<div class="fields">
				<label class="field">Дата<input type="date" bind:value={date} required /></label>
				<label class="field">Начин<select bind:value={method}><option value="cash">В брой</option><option value="bank">По банка</option></select></label>
				{#if holders.length > 1}<label class="field">Прибрал парите<select bind:value={holder}>{#each holders as h (h.id)}<option value={h.id}>{h.name}</option>{/each}</select></label>{/if}
			</div>
			<label class="field">Бележка<input bind:value={note} placeholder="годишна вноска {year}" /></label>
			{#if isClosed(book, monthOf(date))}<p class="notice warn">Месецът на тази дата е приключен. Изберете дата в отворен месец.</p>{/if}
			{#if err}<p class="notice err">{err}</p>{/if}
			<div><button class="btn primary">Запиши плащането</button></div>
		</form>
		{#if receipt}
			<div class="receipt" aria-live="polite">
				<p class="big">✓</p>
				<p><strong>Разписка № {receipt[0].receipt}</strong></p>
				<p>{dateBg(receipt[0].date)}, {receipt[0].method === 'cash' ? 'в брой' : 'по банка'}{holders.length > 1 ? `, прибрал ${holderName(receipt[0].holder)}` : ''}</p>
				{#each receipt as r (r.id)}
					<p class="spread rl"><span>Имот {label(r.unitId)}</span><span class="num">{formatEur(r.amount)}</span></p>
				{/each}
				<p class="sum num">{formatEur(receipt.reduce((t, r) => t + r.amount, 0))}</p>
				<p class="muted small">Лична сметка след плащането: {receipt.map((r) => `${label(r.unitId)}: ${formatEur(s.accounts.get(r.unitId)?.balance ?? 0, { sign: true })}`).join('; ')}</p>
				<button class="btn small" onclick={() => window.print()}>Печат</button>
			</div>
		{/if}
	</section>

	<div class="stack">
		<section class="card stack">
			<div class="spread"><h2>Разписки ({receipts.length})</h2><input class="inp" type="search" placeholder="№ имот или разписка" bind:value={q} aria-label="Търсене" /></div>
			{#if receipts.length}
				<div class="tbl-wrap">
					<table class="tbl">
						<thead><tr><th>№</th><th>Дата</th><th>Имот</th><th>Начин</th>{#if holders.length > 1}<th>Прибрал</th>{/if}<th class="r">Сума</th><th></th></tr></thead>
						<tbody>
							{#each receipts as r (r.no)}
								<tr class={[r.reversed && 'off']} title={r.ps[0].reversed ? `Сторно: ${r.ps[0].reversed.reason}` : (r.ps[0].note ?? '')}>
									<td>{r.no}</td>
									<td>{dateBg(r.ps[0].date)}</td>
									<td>{r.ps.map((p) => label(p.unitId)).join(', ')}</td>
									<td>{r.ps[0].method === 'cash' ? 'в брой' : 'банка'}</td>
									{#if holders.length > 1}<td>{holderName(r.ps[0].holder)}</td>{/if}
									<td class="r">{formatEur(r.total)}</td>
									<td>{#if !r.reversed && !isClosed(book, monthOf(r.ps[0].date))}<button class="btn small" onclick={() => reverse(r.no, r.ps)}>Сторно</button>{/if}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			{:else}
				<p class="muted">Още няма плащания.</p>
			{/if}
		</section>

		{#if holders.length > 1}
			<section class="card stack">
				<h2>Предаване на пари</h2>
				<p class="muted small">Например касиерът предава събраното на домоуправителя. Касата не се променя — само при кого са парите.</p>
				<p class="small">{#each holders as h, i (h.id)}{i ? ' · ' : ''}{h.name}: <strong class="num">{formatEur(s.cashByHolder.get(h.id) ?? 0)}</strong>{/each}</p>
				<form class="stack" onsubmit={transfer}>
					<div class="fields">
						<label class="field">От<select bind:value={tFrom}>{#each holders as h (h.id)}<option value={h.id}>{h.name}</option>{/each}</select></label>
						<label class="field">На<select bind:value={tTo}>{#each holders as h (h.id)}<option value={h.id}>{h.name}</option>{/each}</select></label>
						<label class="field">Сума (€)<input inputmode="decimal" bind:value={tAmount} required /></label>
						<label class="field">Дата<input type="date" bind:value={tDate} required /></label>
					</div>
					<label class="field">Бележка<input bind:value={tNote} /></label>
					{#if tErr}<p class="notice err">{tErr}</p>{/if}
					<div><button class="btn">Запиши предаването</button></div>
				</form>
				{#if book.transfers.length}
					<ul class="plain">
						{#each [...book.transfers].reverse() as t (t.id)}
							<li class="spread">
								<span>{dateBg(t.date)}: {holderName(t.from)} → {holderName(t.to)}{t.note ? ` (${t.note})` : ''}</span>
								<span class="row"><strong class="num">{formatEur(t.amount)}</strong>{#if !isClosed(book, monthOf(t.date))}<button class="btn small" onclick={() => delTransfer(t)}>Изтрий</button>{/if}</span>
							</li>
						{/each}
					</ul>
				{/if}
			</section>
		{/if}
	</div>
</div>

<style>
	.grid {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr);
		gap: 16px;
		align-items: start;
	}
	h2 {
		margin: 0;
		font-size: 18px;
	}
	.receipt {
		border: 2px dashed var(--aqua-line);
		border-radius: var(--radius-md);
		padding: 16px;
		text-align: center;
	}
	.receipt p {
		margin: 4px 0;
	}
	.receipt .big {
		font-size: 34px;
		color: var(--primary);
	}
	.line {
		border-bottom: 1px dashed var(--line);
		padding-bottom: 8px;
	}
	.rm {
		align-self: end;
	}
	.hint {
		margin: 6px 0 0;
	}
	.hint .due {
		color: var(--due);
		font-weight: 600;
	}
	.hint .ok {
		color: var(--primary);
		font-weight: 600;
	}
	.rl {
		max-width: 260px;
		margin: 2px auto !important;
	}
	.plain {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.plain li {
		padding: 6px 0;
		border-top: 1px solid var(--line);
		font-size: 14px;
	}
	.receipt .sum {
		font-size: 26px;
		font-weight: 700;
	}
	@media (max-width: 900px) {
		.grid {
			grid-template-columns: 1fr;
		}
	}
	@media print {
		:global(header),
		:global(.notice),
		form,
		.grid > div,
		.receipt button {
			display: none !important;
		}
	}
</style>
