<script lang="ts">
	import { chargesForMonth, checks } from '#lib/core/ledger.ts';
	import { formatEur, parseEur } from '#lib/core/money.ts';
	import { addMonths, monthLabel, monthOf } from '#lib/core/months.ts';
	import { holderOrFirst, holdersOf, isClosed, newId } from '#lib/core/ops.ts';
	import type { Category, Expense, Method, Scope, UnitKind } from '#lib/core/types.ts';
	import { store } from '#lib/store/book.svelte.ts';
	import { KIND, METHOD } from '#lib/ui/labels.ts';

	const book = $derived(store.book!);
	let month = $state(monthOf(new Date()));
	$effect.pre(() => {
		if (month < book.settings.startMonth) month = book.settings.startMonth;
	});
	const closed = $derived(isClosed(book, month));
	const list = $derived(book.expenses.filter((e) => e.month === month));
	const total = $derived(list.reduce((s, e) => s + e.amount, 0));
	const issues = $derived(checks(book, month));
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
		if (!confirm(`Приключване на ${monthLabel(month)}: сметки ${formatEur(total)}. След това месецът не може да се променя. Продължавате ли?`)) return;
		const res = await store.run([{ op: { t: 'close', month, at: new Date().toISOString(), charges: chargesForMonth(book, month) }, text: `Приключен месец: ${monthLabel(month)}` }]);
		if (res) err = res;
		else msg = `${monthLabel(month)} е приключен.`;
	}

	// Категории
	let catOpen = $state(false);
	let newCat = $state<{ name: string; method: Method; kinds: UnitKind[] }>({ name: '', method: 'equal', kinds: [] });
	async function addCategory(e: SubmitEvent) {
		e.preventDefault();
		if (!newCat.name.trim()) return;
		const r: Category = { id: newId('c'), name: newCat.name.trim(), method: newCat.method, onlyKinds: newCat.kinds.length ? [...newCat.kinds] : undefined };
		const res = await store.run([{ op: { t: 'put', c: 'categories', r }, text: `Нова категория „${r.name}“ (${METHOD[r.method]})` }]);
		if (res) err = res;
		newCat = { name: '', method: 'equal', kinds: [] };
	}
	async function setMethod(c: Category, method: Method) {
		await store.run([{ op: { t: 'put', c: 'categories', r: { ...$state.snapshot(c), method } as Category }, text: `Категория „${c.name}“: ${METHOD[method]}` }]);
	}
	async function delCategory(c: Category) {
		const res = await store.run([{ op: { t: 'del', c: 'categories', id: c.id, reason: 'премахната' }, text: `Изтрита категория „${c.name}“` }]);
		if (res) err = res;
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

		{#if !closed}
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
					{#if holders.length > 1}<label class="field">{paidFrom === 'neighbor' ? 'Върнал му ги' : 'Платил'}<select bind:value={holder}>{#each holders as h (h.id)}<option value={h.id}>{h.name}</option>{/each}</select></label>{/if}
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
		{:else}
			<p class="muted small">Сметки за месеца: {formatEur(total)}. Плащания през месеца: {formatEur(monthPayments)}. След приключване месецът се заключва.</p>
			{#if issues.length}<ul class="notice warn">{#each issues as i, n (n)}<li>{i.text}</li>{/each}</ul>{/if}
			<div><button class="btn" onclick={closeMonth}>Приключи {monthLabel(month)}</button></div>
		{/if}
	</section>

	<section class="card stack">
		<button class="btn small fit" onclick={() => (catOpen = !catOpen)}>{catOpen ? 'Скрий' : 'Покажи'} категориите и правилата</button>
		{#if catOpen}
			<div class="tbl-wrap">
				<table class="tbl">
					<thead><tr><th>Категория</th><th>Как се разпределя</th><th>Само за</th><th></th></tr></thead>
					<tbody>
						{#each book.categories as c (c.id)}
							<tr>
								<td>{c.name}</td>
								<td><select class="inp" value={c.method} onchange={(e) => setMethod(c, e.currentTarget.value as Method)}>{#each Object.entries(METHOD) as [k, l] (k)}<option value={k}>{l}</option>{/each}</select></td>
								<td class="muted">{c.onlyKinds?.map((k) => KIND[k]).join(', ') ?? 'всички имоти'}</td>
								<td><button class="btn small" onclick={() => delCategory(c)}>Изтрий</button></td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
			<form class="stack" onsubmit={addCategory}>
				<div class="fields">
					<label class="field">Нова категория<input bind:value={newCat.name} placeholder="Ток гаражи" /></label>
					<label class="field">Как се разпределя<select bind:value={newCat.method}>{#each Object.entries(METHOD) as [k, l] (k)}<option value={k}>{l}</option>{/each}</select></label>
				</div>
				<div class="row small">
					<span class="muted">Само за:</span>
					{#each Object.entries(KIND) as [k, l] (k)}<label class="check small"><input type="checkbox" value={k} bind:group={newCat.kinds} /> {l}</label>{/each}
				</div>
				<div><button class="btn">Добави категория</button></div>
			</form>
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
