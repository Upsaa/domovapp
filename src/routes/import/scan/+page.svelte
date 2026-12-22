<script lang="ts">
	import { asset, resolve } from '$app/paths';
	import prompt from '#lib/import/prompt.txt?raw';
	import Brand from '#lib/ui/Brand.svelte';
	import CopyText from '#lib/ui/CopyText.svelte';
</script>

<svelte:head><title>Снимки, PDF или тетрадка — Domovapp</title></svelte:head>

<div class="wrap narrow">
	<header class="spread top"><Brand /><a class="btn" href={resolve('/import')}>Назад</a></header>
	<h1 class="title">Снимки, PDF или тетрадка</h1>
	<p class="muted">Domovapp не разчита снимки. AI помощник може да препише документите ви в нашия шаблон, а Domovapp после ги проверява.</p>

	<div class="stack">
		<p class="notice warn">Така документите отиват при външна услуга. Първо закрийте или махнете имена, телефони, имейли, ЕГН и пароли. Те не са нужни за сметките.</p>
		<section class="card stack">
			<h2>1. Изтеглете шаблона</h2>
			<div class="row"><a class="btn primary" href={asset('shablon/domovapp-shablon.xlsx')} download>Изтегли празния шаблон</a><a class="btn" href={asset('shablon/domovapp-primer-popalnen.xlsx')} download>Попълнен пример</a></div>
		</section>
		<section class="card stack">
			<h2>2. Дайте го на AI помощник заедно с документите</h2>
			<p class="muted small">Поставете готовия текст. В него пише как се попълва и какво да не измисля.</p>
			<CopyText text={prompt} label="Копирай текста за AI" />
		</section>
		<section class="card stack">
			<h2>3. Отворете резултата в Domovapp</h2>
			<p class="muted small">Сравнете няколко реда с документите. AI греши в цифри, особено от ръкопис.</p>
			<div class="row"><a class="btn" href={resolve('/import/excel')}>Имам попълнен шаблон</a><a class="btn" href={resolve('/import/other')}>Имам таблица като текст</a></div>
		</section>
	</div>
</div>

<style>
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
	p {
		margin: 0;
	}
	h1 + p {
		margin: 8px 0 18px;
	}
</style>
