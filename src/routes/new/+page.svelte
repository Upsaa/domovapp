<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { formatEur, parseEur } from '#lib/core/money.ts';
	import { isMonth, monthOf } from '#lib/core/months.ts';
	import { newId } from '#lib/core/ops.ts';
	import { MIN_WAGE, setupOps, toEntries, type BuildingInput } from '#lib/core/setup.ts';
	import type { FundMethod, Settings } from '#lib/core/types.ts';
	import { createBook } from '#lib/store/book.svelte.ts';
	import Brand from '#lib/ui/Brand.svelte';
	import { FUND, MONTH_NAMES } from '#lib/ui/labels.ts';

	let name = $state('');
	let address = $state('');
	let buildings = $state<BuildingInput[]>([{ name: 'Блок 1', entrances: [{ name: 'А', from: 1, to: 20, floors: 5, firstFloor: 1 }] }]);
	let startMonth = $state(monthOf(new Date()));
	let openingCash = $state('0');
	let fundMethod = $state<FundMethod>('off');
	let fundAmount = $state('');
	let cashier = $state(false);
	let openingAtCashier = $state(false);
	let annualOn = $state(false);
	let annualOccupied = $state('70,00');
	let annualEmpty = $state('35,00');
	let dueMonth = $state(6);
	let onSale = $state<'keep' | 'reset'>('keep');
	let error = $state('');
	let saving = $state(false);

	const total = $derived(buildings.reduce((s, b) => s + b.entrances.reduce((t, e) => t + Math.max(0, e.to - e.from + 1), 0), 0));
	const legalMin = Math.round(MIN_WAGE['2026'] / 100);

	function addEntrance(b: BuildingInput) {
		const last = b.entrances.at(-1);
		const from = last ? last.to + 1 : 1;
		b.entrances.push({ name: String.fromCharCode(1040 + b.entrances.length), from, to: from + (last ? last.to - last.from : 19), floors: last?.floors ?? 5, firstFloor: 1 });
	}
	function addBuilding() {
		buildings.push({ name: `Блок ${buildings.length + 1}`, entrances: [{ name: 'А', from: 1, to: 20, floors: 5, firstFloor: 1 }] });
	}

	async function create(e: SubmitEvent) {
		e.preventDefault();
		error = '';
		if (!name.trim()) return (error = 'Въведете име на етажната собственост.');
		if (!isMonth(startMonth)) return (error = 'Изберете месец на началото.');
		if (total < 1) return (error = 'Добавете поне един имот.');
		if (total > 2000) return (error = 'Най-много 2000 имота.');
		for (const b of buildings) for (const en of b.entrances) if (en.to < en.from) return (error = `Вход „${en.name}“: последният номер е по-малък от първия.`);
		let cash = 0;
		let amount = 0;
		let annual: Settings['annual'];
		try {
			cash = parseEur(openingCash || '0');
			amount = fundMethod === 'fixed' || fundMethod === 'idealParts' ? parseEur(fundAmount) : 0;
			if (annualOn) annual = { occupied: parseEur(annualOccupied || '0'), empty: parseEur(annualEmpty || '0'), dueMonth };
		} catch (err) {
			return (error = (err as Error).message);
		}
		const holders = cashier ? [{ id: 'main', name: 'Домоуправител' }, { id: 'k', name: 'Касиер' }] : undefined;
		if ((fundMethod === 'fixed' || fundMethod === 'idealParts') && amount <= 0) return (error = 'Въведете сумата за фонд „Ремонт“.');
		saving = true;
		const items = setupOps({
			settings: {
				name: name.trim(),
				address: address.trim() || undefined,
				startMonth,
				openingCash: cash,
				fund: { method: fundMethod, amount },
				minWage: { ...MIN_WAGE },
				holders,
				openingHolder: cashier && openingAtCashier ? 'k' : undefined,
				annual,
				onSale
			},
			buildings: $state.snapshot(buildings)
		});
		await createBook(newId('es'), name.trim(), toEntries(items));
		goto(resolve('/app/units'));
	}
</script>

<svelte:head><title>Нова етажна собственост — Domovapp</title></svelte:head>

<div class="wrap narrow">
	<header class="spread top"><Brand /><a class="btn" href={resolve('/')}>Отказ</a></header>
	<h1 class="title">Нова етажна собственост</h1>
	<p class="muted">Попълнете основното. Всичко може да се промени и по-късно. Данните остават само в този браузър. Имате таблица? <a href={resolve('/import')}>Импорт от Excel</a></p>

	<form class="stack" onsubmit={create}>
		<section class="card stack">
			<h2>1. Име</h2>
			<div class="fields">
				<label class="field">Име (как я наричате)<input bind:value={name} placeholder="бл. 23, вх. А" required /></label>
				<label class="field">Адрес (по желание)<input bind:value={address} placeholder="ул. …, гр. …" /></label>
			</div>
		</section>

		<section class="card stack">
			<h2>2. Сгради, входове и имоти</h2>
			<p class="muted small">Номерата на имотите се създават наведнъж. Магазини, гаражи и отделни имоти се добавят и редактират после в „Имоти“.</p>
			{#each buildings as b, bi (bi)}
				<div class="bld stack">
					<div class="spread">
						<label class="field grow">Сграда<input bind:value={b.name} /></label>
						{#if buildings.length > 1}<button type="button" class="btn small danger" onclick={() => buildings.splice(bi, 1)}>Махни сградата</button>{/if}
					</div>
					<div class="tbl-wrap">
						<table class="tbl">
							<thead><tr><th>Вход</th><th>От №</th><th>До №</th><th>Етажи</th><th>Първи етаж</th><th class="r">Имоти</th><th></th></tr></thead>
							<tbody>
								{#each b.entrances as en, ei (ei)}
									<tr>
										<td><input class="inp w6" bind:value={en.name} aria-label="Вход" /></td>
										<td><input class="inp w5" type="number" min="1" bind:value={en.from} aria-label="От номер" /></td>
										<td><input class="inp w5" type="number" min="1" bind:value={en.to} aria-label="До номер" /></td>
										<td><input class="inp w4" type="number" min="1" max="60" bind:value={en.floors} aria-label="Етажи" /></td>
										<td><input class="inp w4" type="number" min="-3" max="60" bind:value={en.firstFloor} aria-label="Първи етаж" /></td>
										<td class="r">{Math.max(0, en.to - en.from + 1)}</td>
										<td>{#if b.entrances.length > 1}<button type="button" class="btn small" onclick={() => b.entrances.splice(ei, 1)}>Махни</button>{/if}</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
					<div><button type="button" class="btn small" onclick={() => addEntrance(b)}>+ Вход</button></div>
				</div>
			{/each}
			<div class="spread"><button type="button" class="btn small" onclick={addBuilding}>+ Сграда</button><strong>Общо имоти: {total}</strong></div>
		</section>

		<section class="card stack">
			<h2>3. Начало</h2>
			<div class="fields">
				<label class="field">Първи месец в Domovapp<input type="month" bind:value={startMonth} required /></label>
				<label class="field">Пари в касата към началото (€)<input inputmode="decimal" bind:value={openingCash} /></label>
			</div>
			<p class="muted small">Ако някой имот дължи или е платил напред от преди, това се въвежда в „Имоти“ като „Пренесено при старта“.</p>
		</section>

		<section class="card stack">
			<h2>4. Фонд „Ремонт“</h2>
			{#each Object.entries(FUND) as [id, label] (id)}
				<label class="check"><input type="radio" name="fund" value={id} bind:group={fundMethod} /> {label}{id === 'legalMin' ? ` (${formatEur(legalMin)} на имот за 2026)` : ''}</label>
			{/each}
			{#if fundMethod === 'fixed'}
				<label class="field w-200">Сума на имот на месец (€)<input inputmode="decimal" bind:value={fundAmount} placeholder="6,20" /></label>
			{:else if fundMethod === 'idealParts'}
				<label class="field w-200">Обща сума на месец (€)<input inputmode="decimal" bind:value={fundAmount} placeholder="150,00" /></label>
				<p class="muted small">Идеалните части на всеки имот се въвеждат в „Имоти“.</p>
			{/if}
			<p class="muted small">Освободените имоти не плащат и фонда.</p>
		</section>

		<section class="card stack">
			<h2>5. Пари и вноски</h2>
			<h3>У кого са парите</h3>
			<label class="check"><input type="radio" name="holders" value={false} bind:group={cashier} /> У домоуправителя</label>
			<label class="check"><input type="radio" name="holders" value={true} bind:group={cashier} /> У домоуправителя и у касиер</label>
			{#if cashier}
				<label class="check"><input type="checkbox" bind:checked={openingAtCashier} /> Парите при старта са у касиера</label>
				<p class="muted small">При всяко плащане и разход се отбелязва при кого са парите. Имената се сменят в „Настройки“.</p>
			{/if}

			<h3>Годишна вноска</h3>
			<label class="check"><input type="checkbox" bind:checked={annualOn} /> Следим годишна вноска</label>
			{#if annualOn}
				<div class="fields">
					<label class="field">Обитаван имот (€)<input inputmode="decimal" bind:value={annualOccupied} /></label>
					<label class="field">Необитаван имот (€)<input inputmode="decimal" bind:value={annualEmpty} /></label>
					<label class="field">Срок: до края на
						<select bind:value={dueMonth}>{#each MONTH_NAMES.slice(1) as m, i (i)}<option value={i + 1}>{m}</option>{/each}</select>
					</label>
				</div>
				<p class="muted small">Вноската е очаквана сума, не дълг. Всичко внесено през годината се брои към нея. След срока до имотите, които не са я внесли, се появява знак. Червено става само имот с дълг. Освободените не я дължат.</p>
			{/if}

			<h3>При продажба на имот</h3>
			<label class="check"><input type="radio" name="sale" value="keep" bind:group={onSale} /> Сметката остава към имота: новият собственик поема дълга или надплатеното</label>
			<label class="check"><input type="radio" name="sale" value="reset" bind:group={onSale} /> Сметката се нулира: дългът или надплатеното остават на бившия собственик</label>
		</section>

		{#if error}<p class="notice err">{error}</p>{/if}
		<div class="row"><button class="btn primary" disabled={saving}>Създай ({total} имота)</button></div>
	</form>
</div>

<style>
	p a {
		color: var(--primary);
	}
	.narrow {
		max-width: 860px;
	}
	.top {
		margin-bottom: 18px;
	}
	h2 {
		margin: 0;
		font-size: 18px;
	}
	h3 {
		margin: 6px 0 0;
		font-size: 15px;
	}
	.bld {
		border: 1px solid var(--line);
		border-radius: var(--radius-md);
		padding: 14px;
	}
	.grow {
		flex: 1;
		max-width: 320px;
	}
	.w4 {
		width: 70px;
	}
	.w5 {
		width: 90px;
	}
	.w6 {
		width: 80px;
	}
	.w-200 {
		max-width: 260px;
	}
</style>
