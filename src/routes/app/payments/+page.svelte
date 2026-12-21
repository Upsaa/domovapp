<script lang="ts">
	import { page } from '$app/state';
	import { formatEur, parseEur } from '#lib/core/money.ts';
	import { monthOf } from '#lib/core/months.ts';
	import { isClosed, newId, nextReceipt } from '#lib/core/ops.ts';
	import type { Payment } from '#lib/core/types.ts';
	import { store } from '#lib/store/book.svelte.ts';
	import { dateBg, todayIso } from '#lib/ui/labels.ts';

	const book = $derived(store.book!);
	const s = $derived(store.sum!);
	let unitId = $state(page.url.searchParams.get('unit') ?? '');
	let amount = $state('');
	let date = $state(todayIso());
	let method = $state<'cash' | 'bank'>('cash');
	let note = $state('');
	let err = $state('');
	let receipt = $state<Payment | null>(null);
	let q = $state('');
	const selAcc = $derived(unitId ? s.accounts.get(unitId) : undefined);

	const unit = (id: string) => book.units.find((u) => u.id === id);
	const label = (id: string) => {
		const u = unit(id);
		if (!u) return '';
		const e = book.entrances.find((x) => x.id === u.entranceId);
		return book.entrances.length > 1 ? `${u.number} (вх. ${e?.name})` : u.number;
	};
	const list = $derived(
		[...book.payments].reverse().filter((p) => !q || label(p.unitId).includes(q) || String(p.receipt) === q.trim())
	);

	async function add(e: SubmitEvent) {
		e.preventDefault();
		err = '';
		receipt = null;
		if (!unitId) return (err = 'Изберете имот.');
		let cents = 0;
		try {
			cents = parseEur(amount);
		} catch (x) {
			return (err = (x as Error).message);
		}
		const r: Payment = { id: newId('p'), unitId, date, amount: cents, method, note: note.trim() || undefined, receipt: nextReceipt(book) };
		const res = await store.run([{ op: { t: 'put', c: 'payments', r }, text: `Плащане № ${r.receipt}: имот ${label(unitId)}, ${formatEur(cents)}` }]);
		if (res) return (err = res);
		receipt = r;
		amount = note = '';
	}

	async function reverse(p: Payment) {
		const reason = prompt(`Сторно на разписка № ${p.receipt} (${formatEur(p.amount)}). Причина:`);
		if (!reason) return;
		const res = await store.run([{ op: { t: 'reverse', id: p.id, reason, at: new Date().toISOString() }, text: `Сторно на разписка № ${p.receipt}: ${reason}` }]);
		if (res) err = res;
	}
</script>

<svelte:head><title>Плащания — Domovapp</title></svelte:head>

<div class="grid">
	<section class="card stack">
		<h1 class="title">Ново плащане</h1>
		<form class="stack" onsubmit={add}>
			<label class="field">Имот
				<select bind:value={unitId} required>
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
			{#if selAcc}<p class={['small', selAcc.balance < 0 ? 'due' : 'ok']}>{selAcc.balance < 0 ? `Дължи ${formatEur(-selAcc.balance)}` : `Платено, напред с ${formatEur(selAcc.balance)}`}</p>{/if}
			<div class="fields">
				<label class="field">Сума (€)<input inputmode="decimal" bind:value={amount} placeholder="35,00" required /></label>
				<label class="field">Дата<input type="date" bind:value={date} required /></label>
				<label class="field">Начин<select bind:value={method}><option value="cash">В брой</option><option value="bank">По банка</option></select></label>
			</div>
			<label class="field">Бележка<input bind:value={note} placeholder="годишна вноска 2027" /></label>
			{#if isClosed(book, monthOf(date))}<p class="notice warn">Месецът на тази дата е приключен. Изберете дата в отворен месец.</p>{/if}
			{#if err}<p class="notice err">{err}</p>{/if}
			<div><button class="btn primary">Запиши плащането</button></div>
		</form>
		{#if receipt}
			<div class="receipt" aria-live="polite">
				<p class="big">✓</p>
				<p><strong>Разписка № {receipt.receipt}</strong></p>
				<p>Имот {label(receipt.unitId)}, {dateBg(receipt.date)}, {receipt.method === 'cash' ? 'в брой' : 'по банка'}</p>
				<p class="sum num">{formatEur(receipt.amount)}</p>
				<p class="muted small">Лична сметка след плащането: {formatEur(s.accounts.get(receipt.unitId)?.balance ?? 0, { sign: true })}</p>
				<button class="btn small" onclick={() => window.print()}>Печат</button>
			</div>
		{/if}
	</section>

	<section class="card stack">
		<div class="spread"><h2>Плащания ({book.payments.length})</h2><input class="inp" type="search" placeholder="№ имот или разписка" bind:value={q} aria-label="Търсене" /></div>
		{#if list.length}
			<div class="tbl-wrap">
				<table class="tbl">
					<thead><tr><th>№</th><th>Дата</th><th>Имот</th><th>Начин</th><th class="r">Сума</th><th></th></tr></thead>
					<tbody>
						{#each list as p (p.id)}
							<tr class={[p.reversed && 'off']} title={p.reversed ? `Сторно: ${p.reversed.reason}` : (p.note ?? '')}>
								<td>{p.receipt}</td>
								<td>{dateBg(p.date)}</td>
								<td>{label(p.unitId)}</td>
								<td>{p.method === 'cash' ? 'в брой' : 'банка'}</td>
								<td class="r">{formatEur(p.amount)}</td>
								<td>{#if !p.reversed && !isClosed(book, monthOf(p.date))}<button class="btn small" onclick={() => reverse(p)}>Сторно</button>{/if}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{:else}
			<p class="muted">Още няма плащания.</p>
		{/if}
	</section>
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
		.grid > section:last-child,
		.receipt button {
			display: none !important;
		}
	}
</style>
