<script lang="ts">
	import { resolve } from '$app/paths';
	import { checks, type Status } from '#lib/core/ledger.ts';
	import { formatEur } from '#lib/core/money.ts';
	import { store } from '#lib/store/book.svelte.ts';
	import AccountPanel from '#lib/ui/AccountPanel.svelte';
	import Facade from '#lib/ui/Facade.svelte';
	import MonthBars from '#lib/ui/MonthBars.svelte';
	import StatusChips from '#lib/ui/StatusChips.svelte';

	const book = $derived(store.book!);
	const s = $derived(store.sum!);
	const issues = $derived(checks(book));
	let filter = $state<'all' | Status>('all');
	let selected = $state<string | null>(null);
	let entrance = $state<string>('all');
	const sel = $derived(selected && book.units.some((u) => u.id === selected) ? selected : null);
</script>

<svelte:head><title>Табло — Domovapp</title></svelte:head>

{#if !book.expenses.length && !book.payments.length}
	<section class="notice spread start">
		<span>Начало: проверете имотите (живущи, идеални части, освободени), после въведете сметките на месеца и плащанията.</span>
		<span class="row"><a class="btn small" href={resolve('/app/units')}>Имоти</a><a class="btn small primary" href={resolve('/app/expenses')}>Сметки на месеца</a></span>
	</section>
{/if}

<div class="grid">
	<section class="card stack">
		<div class="spread"><h1 class="title">Входът</h1><StatusChips {s} total={book.units.length} bind:filter /></div>
		{#if book.entrances.length > 1}
			<div class="row ents" role="group" aria-label="Вход">
				<button class={['btn', 'small', entrance === 'all' && 'primary']} onclick={() => (entrance = 'all')}>Всички входове</button>
				{#each book.entrances as e (e.id)}<button class={['btn', 'small', entrance === e.id && 'primary']} onclick={() => (entrance = e.id)}>{book.buildings.length > 1 ? `${book.buildings.find((b) => b.id === e.buildingId)?.name}, ` : ''}вход {e.name}</button>{/each}
			</div>
		{/if}
		<Facade {book} accounts={s.accounts} {filter} {entrance} selected={sel} onselect={(id) => (selected = id)} />
	</section>
	<div class="stack">
		<div class="two">
			<section class={['card', 'cash', s.cash < 0 && 'neg']}>
				<p class="label">В касата</p>
				<p class="big num">{formatEur(s.cash)}</p>
				{#if book.settings.fund.method !== 'off'}<p class="hint">Фонд „Ремонт“ (начислен): {formatEur(s.fund)}</p>{/if}
			</section>
			<section class="card">
				<p class="label muted">Дължат</p>
				<p class="big num">{s.owingCount} <span class="muted of">от {book.units.length}</span></p>
				<p class={['num', s.owingCount ? 'due' : 'ok']}>{s.owingCount ? `общо ${formatEur(s.owingTotal)}` : 'Никой не дължи'}</p>
			</section>
		</div>
		{#if sel}
			<section class="card stack">
				<AccountPanel {book} account={s.accounts.get(sel)!} charges={s.charges} unitId={sel} />
				<div class="row">
					<a class="btn small" href="{resolve('/app/unit')}?id={sel}">Отвори имота</a>
					<a class="btn small primary" href="{resolve('/app/payments')}?unit={sel}">+ Плащане</a>
				</div>
			</section>
		{:else}
			<section class="card muted">Изберете прозорец, за да видите личната сметка на имота.</section>
		{/if}
		{#if issues.length}
			<section class="notice warn">
				<strong>Проверки</strong>
				<ul>{#each issues as i, n (n)}<li>{i.text}</li>{/each}</ul>
			</section>
		{/if}
	</div>
</div>
<section class="card mt"><MonthBars byMonth={s.byMonth} /></section>

<style>
	.start {
		margin-bottom: 16px;
	}
	.grid {
		display: grid;
		grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr);
		gap: 16px;
		align-items: start;
	}
	.two {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 16px;
	}
	.cash {
		background: var(--primary);
		border-color: var(--primary);
		color: #fff;
	}
	.cash.neg {
		background: var(--due);
		border-color: var(--due);
	}
	.label {
		margin: 0 0 6px;
		font-size: 14px;
	}
	.cash .label,
	.cash .hint {
		color: #e2f3f3;
	}
	.big {
		margin: 0;
		font-size: 32px;
		font-weight: 700;
		letter-spacing: -1px;
	}
	.of {
		font-size: 16px;
		font-weight: 500;
	}
	.hint,
	.due,
	.ok {
		margin: 6px 0 0;
		font-size: 14px;
	}
	.due,
	.ok {
		font-weight: 600;
	}
	.mt {
		margin-top: 16px;
	}
	ul {
		margin: 6px 0 0;
		padding-left: 18px;
	}
	@media (max-width: 900px) {
		.grid {
			grid-template-columns: 1fr;
		}
	}
	@media (max-width: 520px) {
		.two {
			grid-template-columns: 1fr;
		}
	}
</style>
