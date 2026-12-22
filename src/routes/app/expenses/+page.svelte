<script lang="ts">
	import { chargesForMonth, checks } from '#lib/core/ledger.ts';
	import { formatEur, parseEur } from '#lib/core/money.ts';
	import { addMonths, lastDayOf, monthLabel, monthOf } from '#lib/core/months.ts';
	import { holderOrFirst, holdersOf, isClosed, newId } from '#lib/core/ops.ts';
	import type { Category, Expense, Scope } from '#lib/core/types.ts';
	import { store } from '#lib/store/book.svelte.ts';
	import CategoryForm from '#lib/ui/CategoryForm.svelte';
	import { floorsText, KIND, kindsIn, METHOD, todayIso } from '#lib/ui/labels.ts';

	const book = $derived(store.book!);
	let month = $state(monthOf(new Date()));
	$effect.pre(() => {
		if (month < book.settings.startMonth) month = book.settings.startMonth;
	});
	const closed = $derived(isClosed(book, month));
	/** Месецът още не е започнал или не е свършил (RG-36). */
	const future = $derived(month > monthOf(todayIso()));
	const running = $derived(todayIso() < lastDayOf(month));
	const lastClosed = $derived(closed && !isClosed(book, addMonths(month, 1)));
	const list = $derived(book.expenses.filter((e) => e.month === month));
	const total = $derived(list.reduce((s, e) => s + e.amount, 0));
	const issues = $derived(checks(book, month));
	const kinds = $derived(kindsIn(book.units));
	const catName = $derived(new Map(book.categories.map((c) => [c.id, c.name])));
	const monthPayments = $derived(book.payments.filter((p) => !p.reversed && monthOf(p.date) === month).reduce((s, p) => s + p.amount, 0));

	// Нова сметка
	let categoryId = $state('');
	let amount = $state('');
	let scopeKey = $state('all');
	let period = $state('');
	let note = $state('');
	let paidFrom = $state<'cash' | 'fund' | 'neighbor'>('cash');
	let neighbor = $state('');
	let holder = $state('');
	let doc = $state('');
	let err = $state('');
	const holders = $derived(holdersOf(book.settings));
	const holderName = (id?: string) => holders.find((h) => h.id === holderOrFirst(book.settings, id))?.name ?? '';
	const unitNo = (id: string) => book.units.find((u) => u.id === id)?.number ?? '';
	function paidText(x: Expense): string {
		const p = x.paid;
		if (p.from === 'unit') return `Съсед от имот ${unitNo(p.unitId)} (в негова полза)`;
		const who = holders.length > 1 ? `, ${holderName(p.holder)}` : '';
		if (p.from === 'fund') return `Фонд „Ремонт“${who}`;
		return p.refundTo ? `Каса — върнати на съсед от имот ${unitNo(p.refundTo)}${who}` : `Каса${who}`;
	}
	let msg = $state('');

	const scopes = $derived([
		{ key: 'all', label: 'Цялата етажна собственост', scope: { level: 'all' } as Scope },
		...(book.buildings.length > 1 ? book.buildings.map((b) => ({ key: `b:${b.id}`, label: `Сграда ${b.name}`, scope: { level: 'building', id: b.id } as Scope })) : []),
		...(book.entrances.length > 1
			? book.entrances.map((e) => ({ key: `e:${e.id}`, label: `${book.buildings.find((b) => b.id === e.buildingId)?.name ?? ''}, вход ${e.name}`, scope: { level: 'entrance', id: e.id } as Scope }))
			: [])
	]);
	const scopeLabel = (sc: Scope) => scopes.find((x) => JSON.stringify(x.scope) === JSON.stringify(sc))?.label ?? '';

	async function add(e: SubmitEvent) {
		e.preventDefault();
		err = msg = '';
		if (!categoryId) return (err = 'Изберете категория.');
		let cents = 0;
		try {
			cents = parseEur(amount);
		} catch (x) {
			return (err = (x as Error).message);
		}
		if (paidFrom === 'neighbor' && !neighbor) return (err = 'Изберете кой съсед е платил.');
		const h = holders.length > 1 ? holder || holders[0].id : undefined;
		const paid: Expense['paid'] = paidFrom === 'fund' ? { from: 'fund', holder: h } : { from: 'cash', holder: h, refundTo: paidFrom === 'neighbor' ? neighbor : undefined };
		const r: Expense = { id: newId('x'), month, categoryId, amount: cents, scope: scopes.find((s) => s.key === scopeKey)!.scope, period: period.trim() || undefined, note: note.trim() || undefined, doc: doc.trim() || undefined, paid };
		const res = await store.run([{ op: { t: 'put', c: 'expenses', r }, text: `Сметка ${monthLabel(month)}: ${catName.get(categoryId)} ${formatEur(cents)} — ${paidText(r)}${r.doc ? `, бележка № ${r.doc}` : ''}` }]);
		if (res) return (err = res);
		msg = paidFrom === 'neighbor' ? `Добавено. Върнете ${formatEur(cents)} на съседа от имот ${unitNo(neighbor)} от касата.` : `Добавено: ${catName.get(categoryId)} ${formatEur(cents)}`;
		amount = period = note = doc = '';
		neighbor = '';
	}

	async function remove(x: Expense) {
		const reason = prompt(`Защо изтривате „${catName.get(x.categoryId)}“ ${formatEur(x.amount)}?`);
		if (!reason) return;
		const res = await store.run([{ op: { t: 'del', c: 'expenses', id: x.id, reason }, text: `Изтрита сметка ${monthLabel(x.month)}: ${catName.get(x.categoryId)} ${formatEur(x.amount)} (${reason})` }]);
		if (res) err = res;
	}

	async function closeMonth() {
		if (!confirm(`Приключване на ${monthLabel(month)}: сметки ${formatEur(total)}. След това месецът се заключва. Продължавате ли?`)) return;
		const res = await store.run([{ op: { t: 'close', month, at: new Date().toISOString(), charges: chargesForMonth(book, month) }, text: `Приключен месец: ${monthLabel(month)}` }]);
		if (res) err = res;
		else msg = `${monthLabel(month)} е приключен.`;
	}

	async function reopenMonth() {
		const reason = prompt(`Защо отваряте ${monthLabel(month)}? Дяловете за месеца ще се изчислят наново по сегашните данни за имотите.`);
		if (!reason?.trim()) return;
		err = msg = '';
		const res = await store.run([{ op: { t: 'reopen', month, at: new Date().toISOString(), reason }, text: `Отворен пак: ${monthLabel(month)} (${reason})` }]);
		if (res) err = res;
		else msg = `${monthLabel(month)} е отворен. Поправете грешката и го приключете пак.`;
	}

	// Категории
	let catOpen = $state(false);
	let editing = $state<Category | null>(null);
	const who = (c: Category) =>
		[
			c.onlyUnits?.length ? `само ${c.onlyUnits.map(unitNo).filter(Boolean).join(', ')}` : (c.onlyKinds?.map((k) => KIND[k]).join(', ') ?? 'всички имоти'),
			c.exceptFloors?.length ? `без етаж ${floorsText(c.exceptFloors)}` : ''
		]
			.filter(Boolean)
			.join('; ');
	async function saveCategory(c: Category) {
		err = msg = '';
		const isNew = !book.categories.some((x) => x.id === c.id);
		const res = await store.run([{ op: { t: 'put', c: 'categories', r: c }, text: `${isNew ? 'Нова категория' : 'Категория'} „${c.name}“: ${METHOD[c.method].toLowerCase()}, ${who(c)}${c.decision ? `, решение ${c.decision}` : ''}` }]);
		if (res) err = res;
		else editing = null;
	}
	async function delCategory(c: Category) {
		const res = await store.run([{ op: { t: 'del', c: 'categories', id: c.id, reason: 'премахната' }, text: `Изтрита категория „${c.name}“` }]);
		if (res) err = res;
		else editing = null;
	}
</script>

<svelte:head><title>Сметки — Domovapp</title></svelte:head>

<div class="stack">
	<div class="spread">
		<h1 class="title">Сметки на входа</h1>
		<div class="row">
			<button class="btn small" onclick={() => (month = addMonths(month, -1))} disabled={month <= book.settings.startMonth} aria-label="Предишен месец">‹</button>
			<input class="inp" type="month" bind:value={month} min={book.settings.startMonth} aria-label="Месец" />
			<button class="btn small" onclick={() => (month = addMonths(month, 1))} aria-label="Следващ месец">›</button>
		</div>
	</div>

	{#if err}<p class="notice err">{err}</p>{:else if msg}<p class="notice">{msg}</p>{/if}

	<section class="card stack">
		<div class="spread">
			<h2>{monthLabel(month)}</h2>
			<span class="row">{#if closed}<span class="badge grey">Приключен</span>{/if}<strong class="num">Общо {formatEur(total)}</strong></span>
		</div>
		{#if list.length}
			<div class="tbl-wrap">
				<table class="tbl">
					<thead><tr><th>Категория</th><th>За периода</th><th>Обхват</th><th>Платено от</th><th>Бележка</th><th class="r">Сума</th><th></th></tr></thead>
					<tbody>
						{#each list as x (x.id)}
							<tr>
								<td>{catName.get(x.categoryId)}</td>
								<td>{x.period ?? ''}</td>
								<td>{scopes.length > 1 ? scopeLabel(x.scope) : ''}</td>
								<td>{paidText(x)}</td>
								<td class="muted">{[x.doc ? `№ ${x.doc}` : '', x.note ?? ''].filter(Boolean).join(' · ')}</td>
								<td class="r">{formatEur(x.amount)}</td>
								<td>{#if !closed}<button class="btn small" onclick={() => remove(x)}>Изтрий</button>{/if}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{:else}
			<p class="muted">Няма въведени сметки за този месец.</p>
		{/if}

		{#if future}
			<p class="notice">Месецът още не е започнал. Сметка се въвежда в месеца, в който е излязла.</p>
		{:else if !closed}
			<form class="add stack" onsubmit={add}>
				<h3>Нова сметка</h3>
				<div class="fields">
					<label class="field">Категория<select bind:value={categoryId} required><option value="" disabled>Изберете</option>{#each book.categories as c (c.id)}<option value={c.id}>{c.name}</option>{/each}</select></label>
					<label class="field">Сума (€)<input inputmode="decimal" bind:value={amount} placeholder="7,91" required /></label>
					<label class="field">За периода (по желание)<input bind:value={period} placeholder="15.11–14.12" /></label>
					{#if scopes.length > 1}<label class="field">За кого<select bind:value={scopeKey}>{#each scopes as sc (sc.key)}<option value={sc.key}>{sc.label}</option>{/each}</select></label>{/if}
					<label class="field">Кой плати?
						<select bind:value={paidFrom}>
							<option value="cash">Касата</option>
							{#if book.settings.fund.method !== 'off'}<option value="fund">Фонд „Ремонт“</option>{/if}
							<option value="neighbor">Съсед със свои пари</option>
						</select>
					</label>
					{#if paidFrom === 'neighbor'}
						<label class="field">Съседът от имот
							<select bind:value={neighbor} required><option value="" disabled>Изберете</option>{#each book.units as u (u.id)}<option value={u.id}>{u.number}{u.contact?.name ? `, ${u.contact.name}` : ''}</option>{/each}</select>
						</label>
					{/if}
					{#if holders.length > 1}<label class="field">{paidFrom === 'neighbor' ? 'Върнал му ги' : 'Платил'}<select bind:value={() => holder || holders[0].id, (v) => (holder = v)}>{#each holders as h (h.id)}<option value={h.id}>{h.name}</option>{/each}</select></label>{/if}
					<label class="field">№ на касовата бележка или фактурата<input bind:value={doc} placeholder="0042" /></label>
					<label class="field">Бележка<input bind:value={note} /></label>
				</div>
				{#if paidFrom === 'neighbor'}<p class="muted small">Съседът дава касовата бележка, касата му връща парите. Разходът се дели между всички като обикновена сметка.</p>{/if}
				<div><button class="btn primary">Добави сметката</button></div>
			</form>
		{/if}
	</section>

	<section class="card stack">
		<h2>Приключване на месеца</h2>
		{#if closed}
			<p class="muted">Месецът е приключен. Дяловете са записани и не се преизчисляват.</p>
			{#if lastClosed}
				<p class="muted small">Има грешка? Отворете месеца, поправете я и го приключете пак. Остава записано в историята.</p>
				<div><button class="btn small" onclick={reopenMonth}>Отвори пак {monthLabel(month)}</button></div>
			{:else}
				<p class="muted small">Отварят се поред, от последния приключен месец назад.</p>
			{/if}
		{:else}
			<p class="muted small">Сметки за месеца: {formatEur(total)}. Плащания през месеца: {formatEur(monthPayments)}. След приключване месецът се заключва.</p>
			{#if issues.length}<ul class="notice warn">{#each issues as i, n (n)}<li>{i.text}</li>{/each}</ul>{/if}
			{#if running}<p class="muted small">Може да се приключи от последния ден на месеца нататък.</p>{/if}
			<div><button class="btn" onclick={closeMonth} disabled={running}>Приключи {monthLabel(month)}</button></div>
		{/if}
	</section>

	<section class="card stack">
		<button class="btn small fit" onclick={() => (catOpen = !catOpen)}>{catOpen ? 'Скрий' : 'Покажи'} категориите и правилата</button>
		{#if catOpen}
			<p class="muted small">Промяна в правилото важи за всички неприключени месеци.</p>
			<div class="tbl-wrap">
				<table class="tbl">
					<thead><tr><th>Категория</th><th>Как се дели</th><th>Кой плаща</th><th>Решение</th><th></th></tr></thead>
					<tbody>
						{#each book.categories as c (c.id)}
							<tr>
								<td>{c.name}</td>
								<td>{METHOD[c.method]}</td>
								<td class="muted">{who(c)}</td>
								<td class="muted">{c.decision ?? ''}</td>
								<td><button class="btn small" onclick={() => (editing = c)}>Промени</button></td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
			{#if editing}
				{#key editing.id}
					<CategoryForm category={editing} units={book.units} {kinds} onsave={saveCategory} oncancel={() => (editing = null)} ondelete={catName.has(editing.id) ? () => editing && delCategory(editing) : undefined} />
				{/key}
			{:else}
				<div><button class="btn small" onclick={() => (editing = { id: newId('c'), name: '', method: 'equal' })}>+ Категория</button></div>
			{/if}
		{/if}
	</section>
</div>

<style>
	h2 {
		margin: 0;
		font-size: 18px;
	}
	h3 {
		margin: 0;
		font-size: 15px;
	}
	.add {
		border-top: 1px solid var(--line);
		padding-top: 14px;
	}
	.fit {
		justify-self: start;
	}
	ul.notice {
		margin: 0;
		padding-left: 30px;
	}
</style>
