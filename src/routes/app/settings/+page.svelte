<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { onMount } from 'svelte';
	import { formatEur, parseEur } from '#lib/core/money.ts';
	import type { FundMethod } from '#lib/core/types.ts';
	import { downloadBackup } from '#lib/store/backup.ts';
	import { store } from '#lib/store/book.svelte.ts';
	import { clearCurrentId, deleteBook, isPersisted, requestPersist } from '#lib/store/db.ts';
	import { dateBg, FUND } from '#lib/ui/labels.ts';

	const book = $derived(store.book!);
	let name = $state(store.book!.settings.name);
	let address = $state(store.book!.settings.address ?? '');
	let openingCash = $state((store.book!.settings.openingCash / 100).toLocaleString('bg-BG', { minimumFractionDigits: 2 }));
	let fundMethod = $state<FundMethod>(store.book!.settings.fund.method);
	let fundAmount = $state(store.book!.settings.fund.amount ? (store.book!.settings.fund.amount / 100).toLocaleString('bg-BG', { minimumFractionDigits: 2 }) : '');
	let wageYear = $state(String(new Date().getFullYear()));
	let wage = $state('');
	let persisted = $state(false);
	let msg = $state('');
	let err = $state('');

	onMount(async () => (persisted = await isPersisted()));

	async function saveSettings(e: SubmitEvent) {
		e.preventDefault();
		err = msg = '';
		let cash = 0;
		let amount = 0;
		try {
			cash = parseEur(openingCash.replace('−', '-') || '0');
			amount = fundMethod === 'fixed' || fundMethod === 'idealParts' ? parseEur(fundAmount) : 0;
		} catch (x) {
			return (err = (x as Error).message);
		}
		const res = await store.run([
			{
				op: { t: 'settings', settings: { name: name.trim() || book.settings.name, address: address.trim() || undefined, openingCash: cash, fund: { method: fundMethod, amount } } },
				text: `Настройки: ${FUND[fundMethod]}${amount ? ` ${formatEur(amount)}` : ''}, каса при старта ${formatEur(cash)}`
			}
		]);
		if (res) err = res;
		else msg = 'Настройките са запазени. Промяната важи за неприключените месеци.';
	}

	async function saveWage(e: SubmitEvent) {
		e.preventDefault();
		try {
			const c = parseEur(wage);
			const res = await store.run([{ op: { t: 'settings', settings: { minWage: { ...book.settings.minWage, [wageYear]: c } } }, text: `МРЗ за ${wageYear}: ${formatEur(c)}` }]);
			if (res) err = res;
			wage = '';
		} catch (x) {
			err = (x as Error).message;
		}
	}

	async function backup() {
		if (!store.rec) return;
		downloadBackup(store.rec);
		await store.markBackup();
	}

	async function persist() {
		persisted = await requestPersist();
		if (!persisted) err = 'Браузърът не потвърди постоянно хранилище. Добавете страницата на началния екран или пазете архив редовно.';
	}

	async function remove() {
		if (!store.rec) return;
		const typed = prompt(`Това изтрива „${book.settings.name}“ от този браузър. Изтеглете архив преди това. За потвърждение напишете ИЗТРИЙ`);
		if (typed?.trim().toUpperCase() !== 'ИЗТРИЙ') return;
		await deleteBook(store.rec.id);
		clearCurrentId();
		goto(resolve('/'));
	}
</script>

<svelte:head><title>Настройки — Domovapp</title></svelte:head>

<div class="stack">
	<h1 class="title">Настройки</h1>
	{#if err}<p class="notice err">{err}</p>{:else if msg}<p class="notice">{msg}</p>{/if}

	<section class="card stack">
		<h2>Архив</h2>
		<p class="muted">Данните са само в този браузър. Архивът е файл с цялата история. От него всичко се възстановява на това или друго устройство (начален екран, „Отвори архив“).</p>
		<p class="small">Последен архив: {store.rec?.lastBackup ? dateBg(store.rec.lastBackup) : 'няма'}</p>
		<div class="row">
			<button class="btn primary" onclick={backup}>Изтегли архив</button>
			<button class="btn" onclick={persist} disabled={persisted}>{persisted ? 'Постоянното хранилище е включено' : 'Помоли браузъра да пази данните'}</button>
		</div>
	</section>

	<form class="card stack" onsubmit={saveSettings}>
		<h2>Етажна собственост</h2>
		<div class="fields">
			<label class="field">Име<input bind:value={name} /></label>
			<label class="field">Адрес<input bind:value={address} /></label>
			<label class="field">Пари в касата при старта (€)<input inputmode="decimal" bind:value={openingCash} /></label>
			<label class="field">Начало на воденето<input value={book.settings.startMonth} disabled /></label>
		</div>
		<h3>Фонд „Ремонт“</h3>
		{#each Object.entries(FUND) as [id, label] (id)}
			<label class="check"><input type="radio" name="fund" value={id} bind:group={fundMethod} /> {label}</label>
		{/each}
		{#if fundMethod === 'fixed' || fundMethod === 'idealParts'}
			<label class="field narrow">{fundMethod === 'fixed' ? 'Сума на имот на месец (€)' : 'Обща сума на месец (€)'}<input inputmode="decimal" bind:value={fundAmount} /></label>
		{/if}
		<div><button class="btn primary">Запази</button></div>
	</form>

	<form class="card stack" onsubmit={saveWage}>
		<h2>Минимална работна заплата (за минимума на фонда)</h2>
		<p class="small muted">{Object.entries(book.settings.minWage).map(([y, v]) => `${y}: ${formatEur(v)}`).join('; ')}</p>
		<div class="row">
			<input class="inp yr" type="number" bind:value={wageYear} aria-label="Година" />
			<input class="inp" inputmode="decimal" bind:value={wage} placeholder="МРЗ в евро" aria-label="МРЗ" />
			<button class="btn">Добави</button>
		</div>
	</form>

	<section class="card stack">
		<h2>Изтриване</h2>
		<p class="muted small">Изтрива етажната собственост само от този браузър. Архивите остават у вас.</p>
		<div><button class="btn danger" onclick={remove}>Изтрий от този браузър</button></div>
	</section>
</div>

<style>
	h2 {
		margin: 0;
		font-size: 18px;
	}
	h3 {
		margin: 6px 0 0;
		font-size: 15px;
	}
	.narrow {
		max-width: 260px;
	}
	.yr {
		width: 100px;
	}
</style>
