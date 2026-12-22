<script lang="ts">
	import { goto } from '$app/navigation';
	import { asset, resolve } from '$app/paths';
	import { accounts, cashOnHand, chargesNow, fundState } from '#lib/core/ledger.ts';
	import { formatEur } from '#lib/core/money.ts';
	import { monthLabel } from '#lib/core/months.ts';
	import { newId } from '#lib/core/ops.ts';
	import { toEntries } from '#lib/core/setup.ts';
	import { importBook, TEMPLATE_VERSION, type ImportResult, type Level } from '#lib/import/importer.ts';
	import prompt from '#lib/import/prompt.txt?raw';
	import { readXlsx } from '#lib/import/xlsx.ts';
	import { createBook } from '#lib/store/book.svelte.ts';
	import Brand from '#lib/ui/Brand.svelte';
	import { STATUS_SIGN, STATUS_TEXT, todayIso } from '#lib/ui/labels.ts';

	const TEMPLATE = `shablon/domovapp-shablon-v${TEMPLATE_VERSION}.xlsx` as const;
	const EXAMPLE = `shablon/domovapp-primer-v${TEMPLATE_VERSION}.xlsx` as const;
	const SHOW = 20;
	const LEVELS: Array<{ id: Level; title: string; css: string }> = [
		{ id: 'error', title: 'За поправяне', css: 'notice err' },
		{ id: 'warn', title: 'Проверете', css: 'notice warn' },
		{ id: 'info', title: 'За сведение', css: 'notice' }
	];

	let fileName = $state('');
	let result = $state.raw<ImportResult | null>(null);
	let error = $state('');
	let busy = $state(false);
	let over = $state(false);
	let copied = $state(false);
	let all = $state<Record<Level, boolean>>({ error: false, warn: false, info: false });

	const groups = $derived(LEVELS.map((l) => ({ ...l, items: (result?.issues ?? []).filter((i) => i.level === l.id) })).filter((g) => g.items.length));
	const errors = $derived(result?.issues.filter((i) => i.level === 'error').length ?? 0);

	const view = $derived.by(() => {
		const book = result?.book;
		if (!book) return null;
		const month = [todayIso().slice(0, 7), book.settings.startMonth].sort()[1];
		const byUnit = accounts(book, chargesNow(book));
		const entrance = new Map(book.entrances.map((e) => [e.id, e.name]));
		return {
			book,
			month,
			many: book.entrances.length > 1,
			cash: cashOnHand(book),
			fund: book.settings.fund.method === 'off' ? null : fundState(book, byUnit).inHand,
			spent: book.expenses.reduce((s, e) => s + e.amount, 0),
			paid: book.payments.reduce((s, p) => s + p.amount, 0),
			rows: book.units.map((u) => ({ u, a: byUnit.get(u.id)!, entrance: entrance.get(u.entranceId) }))
		};
	});

	async function open(file: File | undefined) {
		if (!file) return;
		error = '';
		result = null;
		all = { error: false, warn: false, info: false };
		fileName = file.name;
		try {
			if (file.size > 20_000_000) throw new Error('Файлът е твърде голям (над 20 MB).');
			result = importBook(readXlsx(new Uint8Array(await file.arrayBuffer())), todayIso());
		} catch (e) {
			error = (e as Error).message;
		}
	}

	function pick(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		open(input.files?.[0]);
		// Така същият файл може да се избере пак след поправка.
		input.value = '';
	}

	function drop(e: DragEvent) {
		e.preventDefault();
		over = false;
		open(e.dataTransfer?.files[0]);
	}

	async function copyPrompt() {
		try {
			await navigator.clipboard.writeText(prompt);
			copied = true;
			setTimeout(() => (copied = false), 2500);
		} catch {
			error = 'Браузърът не позволи копиране. Текстът е и в лист „Инструкции“ на шаблона.';
		}
	}

	async function save() {
		if (!result?.ok || !result.book || busy) return;
		busy = true;
		try {
			await createBook(newId('es'), result.book.settings.name, toEntries(result.items));
			goto(resolve('/app'));
		} catch {
			error = 'Записът не успя. Браузърът може да е в частен режим или без свободно място.';
			busy = false;
		}
	}
</script>

<svelte:head><title>Импорт от Excel — Domovapp</title></svelte:head>

<div class="wrap narrow">
	<header class="spread top"><Brand /><a class="btn" href={resolve('/')}>Отказ</a></header>
	<h1 class="title">Импорт от Excel</h1>
	<p class="muted">Прехвърлете досегашната си домова книга наведнъж. Файлът се чете само в този браузър и не се изпраща никъде.</p>

	<div class="stack">
		<section class="card stack">
			<h2>1. Попълнете шаблона</h2>
			<p class="muted small">За начало стигат листовете „Сграда“, „Входове“ и „Обекти“. Разходите и плащанията може да ги добавите във файла или после в Domovapp.</p>
			<div class="row">
				<a class="btn primary" href={asset(TEMPLATE)} download>Изтегли шаблона</a>
				<a class="btn" href={asset(EXAMPLE)} download>Попълнен пример</a>
			</div>
			<details>
				<summary>Нека AI го попълни от старите ви файлове</summary>
				<div class="stack ai">
					<p class="small">Качете шаблона и вашите документи в AI помощник и поставете готовия текст. После проверете резултата.</p>
					<p class="notice warn">Така документите отиват при външна услуга. Първо махнете имена, телефони, имейли, ЕГН и пароли. Те не са нужни за сметките.</p>
					<div><button class="btn small" onclick={copyPrompt}>{copied ? '✓ Копирано' : 'Копирай текста за AI'}</button></div>
				</div>
			</details>
		</section>

		<section class="card stack">
			<h2>2. Отворете попълнения файл</h2>
			<label class={['drop', over && 'over']} ondragover={(e) => { e.preventDefault(); over = true; }} ondragleave={() => (over = false)} ondrop={drop}>
				<input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onchange={pick} />
				<strong>{fileName || 'Изберете файл .xlsx'}</strong>
				<span class="muted small">{fileName ? 'Натиснете, за да изберете друг или поправения файл' : 'или го пуснете тук'}</span>
			</label>
			{#if error}<p class="notice err" role="alert">{error}</p>{/if}
		</section>

		{#if result}
			<section class="card stack">
				<h2>3. Проверка</h2>
				<p role="status">
					{#if errors}
						<strong class="due">! {errors === 1 ? 'Има 1 грешка.' : `Има ${errors} грешки.`}</strong> Поправете файла и го отворете пак. Нищо не е записано.
					{:else}
						<strong class="ok">✓ Файлът може да се внесе.</strong> {groups.some((g) => g.id === 'warn') ? 'Първо вижте бележките.' : ''}
					{/if}
				</p>
				{#each groups as g (g.id)}
					<div class={g.css}>
						<strong>{g.title} ({g.items.length})</strong>
						<ul>
							{#each all[g.id] ? g.items : g.items.slice(0, SHOW) as i, n (n)}
								<li><span class="where">{i.sheet}{i.row ? `, ред ${i.row}` : ''}:</span> {i.text}</li>
							{/each}
						</ul>
						{#if g.items.length > SHOW && !all[g.id]}<button class="btn small" onclick={() => (all[g.id] = true)}>Покажи всички {g.items.length}</button>{/if}
					</div>
				{/each}
			</section>
		{/if}

		{#if result?.ok && view}
			<section class="card stack">
				<h2>4. Преглед</h2>
				<p class="muted small">Така ще изглежда „{view.book.settings.name}“ към края на месеца ({monthLabel(view.month)}). Сравнете със старите си записки.</p>
				<dl>
					<div><dt>Имоти</dt><dd>{view.book.units.length}</dd></div>
					<div><dt>Разходи ({view.book.expenses.length})</dt><dd>{formatEur(view.spent)}</dd></div>
					<div><dt>Плащания ({view.book.payments.length})</dt><dd>{formatEur(view.paid)}</dd></div>
					<div><dt>Каса</dt><dd class={view.cash < 0 ? 'due' : ''}>{formatEur(view.cash)}</dd></div>
					{#if view.fund !== null}<div><dt>Фонд „Ремонт“</dt><dd class={view.fund < 0 ? 'due' : ''}>{formatEur(view.fund)}</dd></div>{/if}
				</dl>
				<div class="tbl-wrap units">
					<table class="tbl">
						<thead><tr><th>Имот</th><th class="r">Лична сметка</th><th></th><th class="r">Отпреди</th><th class="r">Платено</th><th class="r">Дял от разходите</th>{#if view.fund !== null}<th class="r">Фонд</th>{/if}</tr></thead>
						<tbody>
							{#each view.rows as { u, a, entrance } (u.id)}
								<tr>
									<td><strong>{u.number}</strong>{#if view.many}<span class="muted small">{` вх. ${entrance}`}</span>{/if}</td>
									<td class={['r', a.balance < 0 && 'due']}><strong>{formatEur(a.balance, { sign: true })}</strong></td>
									<td><span class={['badge', a.status]}>{STATUS_SIGN[a.status]} {STATUS_TEXT[a.status]}</span></td>
									<td class="r">{formatEur(a.opening)}</td>
									<td class="r">{formatEur(a.paid)}</td>
									<td class="r">{formatEur(a.charged)}</td>
									{#if view.fund !== null}<td class="r">{formatEur(a.fund)}</td>{/if}
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
				<p class="muted small">Създава се нова етажна собственост. Другите на това устройство не се променят.</p>
				<div class="row"><button class="btn primary" onclick={save} disabled={busy}>Внеси {view.book.units.length} имота</button><a class="btn" href={resolve('/')}>Отказ</a></div>
			</section>
		{/if}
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
	summary {
		cursor: pointer;
		color: var(--primary);
		font-weight: 500;
	}
	.ai {
		margin-top: 12px;
	}
	.drop {
		display: grid;
		justify-items: center;
		gap: 4px;
		padding: 28px 16px;
		text-align: center;
		overflow-wrap: anywhere;
		border: 2px dashed var(--aqua-line);
		border-radius: var(--radius-md);
		cursor: pointer;
	}
	.drop:hover,
	.drop.over {
		background: var(--aqua-tint);
	}
	.drop:focus-within {
		outline: 3px solid var(--primary);
		outline-offset: 2px;
	}
	.drop input {
		position: absolute;
		opacity: 0;
		width: 1px;
		height: 1px;
	}
	.notice ul {
		margin: 6px 0;
		padding-left: 18px;
		display: grid;
		gap: 4px;
	}
	.where {
		font-weight: 600;
	}
	dl {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
		gap: 12px;
		margin: 0;
	}
	dt {
		font-size: 13px;
		color: var(--muted);
	}
	dd {
		margin: 2px 0 0;
		font-size: 20px;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}
	.units {
		max-height: 460px;
		overflow: auto;
	}
	.units th {
		position: sticky;
		top: 0;
		background: var(--card);
	}
	.units td {
		white-space: nowrap;
	}
</style>
