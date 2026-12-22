<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { formatEur } from '#lib/core/money.ts';
	import { monthOf } from '#lib/core/months.ts';
	import { holderOrFirst, holdersOf, isClosed, newId, type Op } from '#lib/core/ops.ts';
	import type { OwnerChange, Unit } from '#lib/core/types.ts';
	import { store } from '#lib/store/book.svelte.ts';
	import AccountPanel from '#lib/ui/AccountPanel.svelte';
	import { dateBg, KIND, OCCUPANCY, todayIso } from '#lib/ui/labels.ts';

	const book = $derived(store.book!);
	const s = $derived(store.sum!);
	const id = $derived(page.url.searchParams.get('id') ?? '');
	const unit = $derived(book.units.find((u) => u.id === id));
	const entrance = $derived(unit ? book.entrances.find((e) => e.id === unit.entranceId) : undefined);
	const holders = $derived(holdersOf(book.settings));
	const holderName = (hid?: string) => holders.find((h) => h.id === holderOrFirst(book.settings, hid))?.name ?? '';
	const mode = $derived(book.settings.onSale ?? 'keep');
	const balance = $derived(unit ? (s.accounts.get(unit.id)?.balance ?? 0) : 0);
	const changes = $derived(unit ? book.ownerChanges.filter((o) => o.unitId === unit.id).sort((a, b) => b.date.localeCompare(a.date)) : []);

	// Смяна на собственика (RG-24)
	let saleOpen = $state(false);
	let saleDate = $state(todayIso());
	let formerName = $state('');
	let newName = $state('');
	let newPhone = $state('');
	let saleNote = $state('');
	let err = $state('');
	let msg = $state('');

	async function recordSale(e: SubmitEvent) {
		e.preventDefault();
		if (!unit) return;
		err = msg = '';
		const r: OwnerChange = { id: newId('o'), unitId: unit.id, date: saleDate, mode, balance, formerName: formerName.trim() || undefined, note: saleNote.trim() || undefined };
		const items: Array<{ op: Op; text: string }> = [
			{
				op: { t: 'put', c: 'ownerChanges', r },
				text: `Смяна на собственика на имот ${unit.number}: ${mode === 'keep' ? 'сметката остава към имота' : `сметката се нулира, ${formatEur(balance, { sign: true })} остават на бившия собственик`}`
			}
		];
		if (newName.trim() || newPhone.trim()) {
			const next: Unit = { ...$state.snapshot(unit), contact: { name: newName.trim() || undefined, phone: newPhone.trim() || undefined } };
			items.push({ op: { t: 'put', c: 'units', r: next }, text: `Имот ${unit.number}: нов контакт` });
		}
		const res = await store.run(items);
		if (res) return (err = res);
		msg = 'Смяната е записана.';
		saleOpen = false;
		formerName = newName = newPhone = saleNote = '';
	}

	async function settle(o: OwnerChange) {
		if (!unit) return;
		const date = prompt(o.balance < 0 ? `Бившият собственик плаща ${formatEur(-o.balance)}. Дата (ГГГГ-ММ-ДД):` : `Връщате ${formatEur(o.balance)} на бившия собственик. Дата (ГГГГ-ММ-ДД):`, todayIso());
		if (!date) return;
		let holder: string | undefined;
		if (holders.length > 1) {
			const pick = prompt(`При кого ${o.balance < 0 ? 'влизат' : 'са били'} парите? ${holders.map((h, i) => `${i + 1} — ${h.name}`).join(', ')}`, '1');
			holder = holders[Number(pick) - 1]?.id;
			if (!holder) return;
		}
		const res = await store.run([
			{
				op: { t: 'put', c: 'ownerChanges', r: { ...$state.snapshot(o), settled: { date, holder } } },
				text: `Уредена сметка на бившия собственик на имот ${unit.number}: ${o.balance < 0 ? `платени ${formatEur(-o.balance)}` : `върнати ${formatEur(o.balance)}`}`
			}
		]);
		if (res) err = res;
	}

	async function removeChange(o: OwnerChange) {
		if (!unit) return;
		const reason = prompt('Защо изтривате тази смяна на собственика?');
		if (!reason) return;
		const res = await store.run([{ op: { t: 'del', c: 'ownerChanges', id: o.id, reason }, text: `Изтрита смяна на собственика на имот ${unit.number} (${reason})` }]);
		if (res) err = res;
	}
</script>

<svelte:head><title>Имот {unit?.number ?? ''} — Domovapp</title></svelte:head>

{#if unit}
	<div class="grid">
		<section class="card"><AccountPanel {book} account={s.accounts.get(unit.id)!} charges={s.charges} unitId={unit.id} /></section>
		<section class="card stack">
			<h2>Данни</h2>
			<dl>
				<dt>Вход</dt><dd>{entrance?.name}</dd>
				<dt>Вид</dt><dd>{KIND[unit.kind]}, етаж {unit.floor}</dd>
				{#if unit.areaM2}<dt>Площ</dt><dd>{unit.areaM2.toLocaleString('bg-BG')} м²</dd>{/if}
				{#if unit.idealPart}<dt>Идеални части</dt><dd>{unit.idealPart.toLocaleString('bg-BG')} %</dd>{/if}
				<dt>Статус</dt><dd>{OCCUPANCY[unit.occupancy]}</dd>
				<dt>Живущи</dt><dd>{unit.residents}{unit.kidsUnder6 ? `, от тях ${unit.kidsUnder6} деца под 6 г.` : ''}{unit.pets ? `, животни: ${unit.pets}` : ''}</dd>
				{#if unit.contact?.name}<dt>Контакт</dt><dd>{unit.contact.name} {unit.contact.phone ?? ''}</dd>{/if}
			</dl>
			<div class="row">
				<a class="btn primary" href="{resolve('/app/payments')}?unit={unit.id}">+ Плащане</a>
				<a class="btn" href={resolve('/app/units')}>Към имотите</a>
			</div>
		</section>
	</div>

	<section class="card stack mt">
		<div class="spread">
			<h2>Смяна на собственика</h2>
			{#if !saleOpen}<button class="btn small" onclick={() => (saleOpen = true)}>Имотът е продаден</button>{/if}
		</div>
		{#if err}<p class="notice err">{err}</p>{:else if msg}<p class="notice">{msg}</p>{/if}
		{#if saleOpen}
			<form class="stack" onsubmit={recordSale}>
				<p class="small">
					Сметката сега: <strong class="num">{formatEur(balance, { sign: true })}</strong>.
					{#if mode === 'keep'}По настройките сметката остава към имота: новият собственик поема {balance < 0 ? 'дълга' : balance > 0 ? 'надплатеното' : 'нулева сметка'}.
					{:else}По настройките сметката на имота става 0 €, а {formatEur(balance, { sign: true })} остават на бившия собственик, докато не се уредят.{/if}
					<span class="muted">Промяна — в „Настройки“.</span>
				</p>
				<div class="fields">
					<label class="field">Дата<input type="date" bind:value={saleDate} required /></label>
					<label class="field">Бивш собственик (по желание)<input bind:value={formerName} /></label>
					<label class="field">Нов собственик (по желание)<input bind:value={newName} /></label>
					<label class="field">Телефон на новия (по желание)<input bind:value={newPhone} inputmode="tel" /></label>
				</div>
				<label class="field">Бележка<input bind:value={saleNote} /></label>
				{#if isClosed(book, monthOf(saleDate))}<p class="notice warn">Месецът на тази дата е приключен.</p>{/if}
				<div class="row"><button class="btn primary">Запиши смяната</button><button type="button" class="btn" onclick={() => (saleOpen = false)}>Отказ</button></div>
			</form>
		{/if}
		{#if changes.length}
			<ul class="plain">
				{#each changes as o (o.id)}
					<li class="spread">
						<span>
							{dateBg(o.date)}{o.formerName ? `, бивш собственик: ${o.formerName}` : ''} —
							{#if o.mode === 'keep'}сметката остана към имота
							{:else if o.balance === 0}сметката беше на нула
							{:else if o.settled}{o.balance < 0 ? `платени ${formatEur(-o.balance)}` : `върнати ${formatEur(o.balance)}`} на {dateBg(o.settled.date)}{holders.length > 1 ? ` (${holderName(o.settled.holder)})` : ''}
							{:else}<span class={o.balance < 0 ? 'due' : 'ok'}>{o.balance < 0 ? `дължи ${formatEur(-o.balance)}` : `да му се върнат ${formatEur(o.balance)}`}</span>{/if}
						</span>
						<span class="row">
							{#if o.mode === 'reset' && o.balance !== 0 && !o.settled}<button class="btn small" onclick={() => settle(o)}>Уредено</button>{/if}
							{#if !o.settled && !isClosed(book, monthOf(o.date))}<button class="btn small" onclick={() => removeChange(o)}>Изтрий</button>{/if}
						</span>
					</li>
				{/each}
			</ul>
		{/if}
	</section>
{:else}
	<p class="notice warn">Имотът не е намерен. <a href={resolve('/app/units')}>Към имотите</a></p>
{/if}

<style>
	.grid {
		display: grid;
		grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr);
		gap: 16px;
		align-items: start;
	}
	h2 {
		margin: 0;
		font-size: 18px;
	}
	.mt {
		margin-top: 16px;
	}
	.plain {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.plain li {
		padding: 8px 0;
		border-top: 1px solid var(--line);
		font-size: 14px;
	}
	.due {
		color: var(--due);
		font-weight: 600;
	}
	.ok {
		color: var(--primary);
		font-weight: 600;
	}
	dl {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 6px 14px;
		margin: 0;
		font-size: 14px;
	}
	dt {
		color: var(--muted);
	}
	dd {
		margin: 0;
	}
	@media (max-width: 900px) {
		.grid {
			grid-template-columns: 1fr;
		}
	}
</style>
