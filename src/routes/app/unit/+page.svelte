<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { store } from '#lib/store/book.svelte.ts';
	import AccountPanel from '#lib/ui/AccountPanel.svelte';
	import { KIND, OCCUPANCY } from '#lib/ui/labels.ts';

	const book = $derived(store.book!);
	const s = $derived(store.sum!);
	const id = $derived(page.url.searchParams.get('id') ?? '');
	const unit = $derived(book.units.find((u) => u.id === id));
	const entrance = $derived(unit ? book.entrances.find((e) => e.id === unit.entranceId) : undefined);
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
