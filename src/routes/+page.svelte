<script lang="ts">
	import { summarize, type Status } from '#lib/core/ledger.ts';
	import { formatEur } from '#lib/core/money.ts';
	import type { Unit } from '#lib/core/types.ts';
	import { demoBook as book } from '#lib/sample/demo.ts';
	import logo from '#lib/assets/logo.svg';
	import { asset } from '$app/paths';

	const features = [
		{ img: 'brand/spot-all-paid.webp', title: 'Кой е платил', text: 'Всеки имот е прозорец: светъл, когато е платено, червен, когато дължи.' },
		{ img: 'brand/spot-empty-book.webp', title: 'Всичко е записано', text: 'Всяко плащане и всяка сметка остават в историята. Нищо не изчезва.' },
		{ img: 'brand/spot-vote.webp', title: 'Решения без събрание', text: 'Допитвания и гласуване за дребните неща, с протокол накрая.' },
		{ img: 'brand/spot-report.webp', title: 'Месечен отчет', text: 'Щом сметките на месеца са въведени, всеки съсед получава отчет.' }
	] as const;

	const s = summarize(book);
	const categoryName = new Map(book.categories.map((c) => [c.id, c.name]));
	const floors = [...new Set(book.units.map((u) => u.floor))].sort((a, b) => b - a);
	const monthName = (m: string) =>
		new Date(`${m}-01T12:00:00`).toLocaleDateString('bg-BG', { month: 'long', year: 'numeric' });

	type Filter = 'all' | Status;
	let filter = $state<Filter>('all');
	let selectedId = $state(book.units.find((u) => s.accounts.get(u.id)?.status === 'owes')?.id ?? '1');

	const selected = $derived(book.units.find((u) => u.id === selectedId)!);
	const account = $derived(s.accounts.get(selectedId)!);
	const months = $derived.by(() => {
		const out = new Map<string, { total: number; items: { name: string; amount: number }[] }>();
		for (const c of s.charges.filter((c) => c.unitId === selectedId)) {
			const m = out.get(c.month) ?? { total: 0, items: [] };
			m.total += c.amount;
			m.items.push({ name: categoryName.get(c.categoryId) ?? c.categoryId, amount: c.amount });
			out.set(c.month, m);
		}
		return [...out.entries()].sort(([a], [b]) => b.localeCompare(a));
	});
	const payments = $derived(book.payments.filter((p) => p.unitId === selectedId));

	const statusOf = (u: Unit) => s.accounts.get(u.id)!.status;
	const sign: Record<Status, string> = { paid: '✓', owes: '!', exempt: '—' };
	const statusText: Record<Status, string> = { paid: 'Платено', owes: 'Дължи', exempt: 'Освободен' };

	const chips: { id: Filter; label: string; count: number }[] = [
		{ id: 'all', label: 'Всички', count: book.units.length },
		{ id: 'owes', label: 'Дължат', count: s.owingCount },
		{ id: 'paid', label: 'Платени', count: s.paidCount },
		{ id: 'exempt', label: 'Освободени', count: s.exemptCount }
	];

	const maxMonth = Math.max(...s.byMonth.values());
</script>

<div class="page">
	<header class="top">
		<div class="brand">
			<img class="mark" src={logo} alt="" width="44" height="44" />
			<div>
				<p class="name">Domovapp</p>
				<p class="where">{book.name}</p>
			</div>
		</div>
		<p class="demo">Демо с измислени данни</p>
	</header>

	<main class="grid">
		<section class="card facade-card" aria-labelledby="facade-title">
			<div class="card-head">
				<h1 id="facade-title">Входът</h1>
				<div class="chips" role="group" aria-label="Покажи">
					{#each chips as chip (chip.id)}
						<button
							class={['chip', filter === chip.id && 'on']}
							aria-pressed={filter === chip.id}
							onclick={() => (filter = chip.id)}
						>
							{chip.label} <span class="num">{chip.count}</span>
						</button>
					{/each}
				</div>
			</div>

			<div class="building">
				<div class="roof" aria-hidden="true"></div>
				<div class="facade">
					{#each floors as floor (floor)}
						<div class="floor">
							<span class="floor-no" aria-hidden="true">{floor}</span>
							{#each book.units.filter((u) => u.floor === floor) as u (u.id)}
								<button
									class={[
										'window',
										statusOf(u),
										filter !== 'all' && filter !== statusOf(u) && 'dim',
										u.id === selectedId && 'sel'
									]}
									aria-pressed={u.id === selectedId}
									aria-label="{u.label}: {statusText[statusOf(u)]}"
									onclick={() => (selectedId = u.id)}
								>
									<span class="no">{u.id}</span>
									<span class="sign" aria-hidden="true">{sign[statusOf(u)]}</span>
								</button>
							{/each}
						</div>
					{/each}
					<div class="door" aria-hidden="true"></div>
				</div>
			</div>
		</section>

		<div class="side">
			<section class="card cash" aria-label="Каса">
				<p class="label">В касата</p>
				<p class="big num">{formatEur(s.cash)}</p>
				<p class="hint">Пари на входа днес: начална наличност, плюс вноските, минус платените сметки.</p>
			</section>

			<section class="card owing" aria-label="Дължат">
				<p class="label">Дължат</p>
				<p class="big num">{s.owingCount} <span class="of">имота</span></p>
				<p class="due-sum num">общо {formatEur(s.owingTotal)}</p>
			</section>

			<section class="card account" aria-labelledby="acc-title">
				<div class="acc-head">
					<h2 id="acc-title">{selected.label}</h2>
					<span class="badge {account.status}">{sign[account.status]} {statusText[account.status]}</span>
				</div>
				<p class="balance num {account.status}">
					{account.balance === 0 ? '0,00 €' : formatEur(account.balance, { sign: true })}
				</p>
				{#if selected.exempt}
					<p class="hint">{selected.exempt.reason}. Делът му се поема от останалите имоти.</p>
				{/if}
				<dl class="sumrows">
					<div><dt>Пренесено от минали години</dt><dd class="num">{formatEur(account.opening, { sign: true })}</dd></div>
					<div><dt>Платено</dt><dd class="num">{formatEur(account.paid, { sign: true })}</dd></div>
					<div><dt>Дял от сметките на входа</dt><dd class="num">{formatEur(-account.charged)}</dd></div>
				</dl>

				{#each months as [month, m] (month)}
					<details class="month">
						<summary><span>{monthName(month)}</span><span class="num">{formatEur(m.total)}</span></summary>
						<ul>
							{#each m.items as item, i (i)}
								<li><span>{item.name}</span><span class="num">{formatEur(item.amount)}</span></li>
							{/each}
						</ul>
					</details>
				{/each}

				{#if payments.length}
					<h3>Плащания</h3>
					<ul class="pays">
						{#each payments as p (p.id)}
							<li>
								<span>{new Date(p.date).toLocaleDateString('bg-BG')} · {p.method === 'cash' ? 'в брой' : 'по банка'}</span>
								<span class="num">{formatEur(p.amount, { sign: true })}</span>
							</li>
						{/each}
					</ul>
				{/if}
			</section>
		</div>

		<section class="card months" aria-labelledby="exp-title">
			<h2 id="exp-title">Сметки на входа по месеци</h2>
			<ul class="bars">
				{#each [...s.byMonth] as [month, total] (month)}
					<li>
						<span class="m">{monthName(month)}</span>
						<span class="bar"><span style="width: {(total / maxMonth) * 100}%"></span></span>
						<span class="num">{formatEur(total)}</span>
					</li>
				{/each}
			</ul>
		</section>
	</main>

	<section class="features" aria-labelledby="feat-title">
		<h2 id="feat-title">Какво ще може Domovapp</h2>
		<ul>
			{#each features as f (f.img)}
				<li class="card">
					<img src={asset(f.img)} alt="" width="120" height="120" loading="lazy" />
					<h3>{f.title}</h3>
					<p>{f.text}</p>
				</li>
			{/each}
		</ul>
	</section>

	<footer class="foot">
		Отворен код под лиценз AGPL-3.0. <a href="https://github.com/Upsaa/domovapp">Кодът в GitHub</a>
	</footer>
</div>

<style>
	.page {
		max-width: 1180px;
		margin: 0 auto;
		padding: 20px 20px 40px;
	}
	.top {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		margin-bottom: 20px;
	}
	.brand {
		display: flex;
		align-items: center;
		gap: 12px;
	}
	.mark {
		width: 44px;
		height: 44px;
	}
	.name {
		margin: 0;
		font-size: 22px;
		font-weight: 700;
		letter-spacing: -0.4px;
	}
	.where {
		margin: 0;
		color: var(--muted);
		font-size: 14px;
	}
	.demo {
		margin: 0;
		font-size: 13px;
		padding: 6px 12px;
		border-radius: 999px;
		background: var(--aqua-tint);
		color: var(--primary);
		font-weight: 500;
	}

	.grid {
		display: grid;
		grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
		gap: 18px;
		align-items: start;
	}
	.side {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 18px;
	}
	.card {
		background: var(--card);
		border: 1px solid var(--line);
		border-radius: var(--radius-lg);
		padding: 20px;
	}
	h1,
	h2 {
		margin: 0;
		font-size: 20px;
		font-weight: 600;
		letter-spacing: -0.3px;
	}
	h3 {
		margin: 18px 0 8px;
		font-size: 15px;
		font-weight: 600;
	}
	.label {
		margin: 0 0 6px;
		font-size: 14px;
		color: var(--muted);
	}
	.big {
		margin: 0;
		font-size: 34px;
		font-weight: 700;
		letter-spacing: -1px;
	}
	.hint {
		margin: 8px 0 0;
		font-size: 13px;
		line-height: 1.45;
		color: var(--muted);
	}

	/* Каса */
	.cash {
		background: var(--primary);
		border-color: var(--primary);
		color: #fff;
	}
	.cash .label,
	.cash .hint {
		color: #cdeced;
	}
	.of {
		font-size: 18px;
		font-weight: 500;
		color: var(--muted);
	}
	.due-sum {
		margin: 6px 0 0;
		color: var(--due);
		font-weight: 600;
	}

	/* Фасадата */
	.card-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		margin-bottom: 18px;
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	.chip {
		border: 1px solid var(--line);
		background: #fff;
		border-radius: 999px;
		padding: 6px 12px;
		font-size: 14px;
		cursor: pointer;
	}
	.chip.on {
		background: var(--ink);
		border-color: var(--ink);
		color: #fff;
	}
	.building {
		max-width: 440px;
		margin: 0 auto;
	}
	.roof {
		height: 46px;
		margin: 0 -16px;
		background: var(--aqua-tint);
		clip-path: polygon(50% 0, 100% 100%, 0 100%);
	}
	.facade {
		border: 3px solid var(--aqua);
		border-top: 0;
		border-radius: 0 0 18px 18px;
		padding: 18px 18px 0;
		background: #fff;
	}
	.floor {
		display: grid;
		grid-template-columns: 18px repeat(3, 1fr);
		align-items: center;
		gap: 12px;
		margin-bottom: 12px;
	}
	.floor-no {
		font-size: 12px;
		color: var(--muted);
		text-align: center;
	}
	.window {
		position: relative;
		height: 64px;
		border-radius: var(--radius-md);
		border: 2px solid transparent;
		cursor: pointer;
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 0 12px;
		transition:
			opacity 0.2s,
			transform 0.15s;
	}
	.window .no {
		font-size: 18px;
		font-weight: 600;
	}
	.window .sign {
		font-size: 15px;
		font-weight: 700;
	}
	.window.paid {
		background: var(--aqua);
		border-color: var(--aqua-line);
	}
	.window.owes {
		background: var(--due-tint);
		border-color: var(--due);
		color: var(--due);
	}
	.window.exempt {
		background: var(--off);
		border-color: #d5dedf;
		color: var(--muted);
	}
	.window.dim {
		opacity: 0.25;
	}
	.window.sel {
		box-shadow:
			0 0 0 3px #fff,
			0 0 0 5px var(--ink);
	}
	.window:active {
		transform: scale(0.97);
	}
	.door {
		width: 64px;
		height: 74px;
		margin: 6px auto 0;
		background: var(--primary);
		border-radius: 10px 10px 0 0;
	}

	/* Лична сметка */
	.account {
		grid-column: 1 / -1;
	}
	.acc-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}
	.badge {
		font-size: 13px;
		font-weight: 600;
		padding: 5px 10px;
		border-radius: 999px;
	}
	.badge.paid {
		background: var(--aqua-tint);
		color: var(--primary);
	}
	.badge.owes {
		background: var(--due-tint);
		color: var(--due);
	}
	.badge.exempt {
		background: var(--off);
		color: var(--muted);
	}
	.balance {
		margin: 10px 0 4px;
		font-size: 40px;
		font-weight: 700;
		letter-spacing: -1px;
	}
	.balance.owes {
		color: var(--due);
	}
	.balance.paid {
		color: var(--primary);
	}
	.sumrows {
		margin: 14px 0 6px;
		padding: 0;
	}
	.sumrows div,
	.month summary,
	.month li,
	.pays li {
		display: flex;
		justify-content: space-between;
		gap: 12px;
		padding: 8px 0;
		font-size: 15px;
	}
	.sumrows div {
		border-top: 1px solid var(--line);
	}
	.sumrows dt {
		color: var(--muted);
	}
	.sumrows dd {
		margin: 0;
		font-weight: 600;
	}
	.month {
		border-top: 1px solid var(--line);
	}
	.month summary {
		cursor: pointer;
		font-weight: 600;
		list-style: none;
	}
	.month summary::-webkit-details-marker {
		display: none;
	}
	.month summary span:first-child::before {
		content: '▸ ';
		color: var(--muted);
	}
	.month[open] summary span:first-child::before {
		content: '▾ ';
	}
	.month ul,
	.pays {
		list-style: none;
		margin: 0;
		padding: 0 0 6px 14px;
	}
	.month li,
	.pays li {
		padding: 4px 0;
		color: var(--muted);
		font-size: 14px;
	}
	.pays {
		padding-left: 0;
	}

	/* Месеци */
	.months {
		grid-column: 1 / -1;
	}
	.bars {
		list-style: none;
		margin: 16px 0 0;
		padding: 0;
		display: grid;
		grid-template-columns: auto 1fr auto;
		gap: 10px 12px;
	}
	.bars li {
		display: grid;
		grid-column: 1 / -1;
		grid-template-columns: subgrid;
		align-items: center;
		white-space: nowrap;
		gap: 12px;
		font-size: 15px;
	}
	.bars .m {
		color: var(--muted);
	}
	.bar {
		height: 12px;
		border-radius: 999px;
		background: var(--aqua-tint);
		overflow: hidden;
	}
	.bar span {
		display: block;
		height: 100%;
		background: var(--aqua-line);
		border-radius: 999px;
	}
	.bars .num {
		text-align: right;
		font-weight: 600;
	}

	/* Какво ще може */
	.features {
		margin-top: 36px;
	}
	.features ul {
		list-style: none;
		margin: 16px 0 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 18px;
	}
	.features li {
		text-align: center;
	}
	.features img {
		display: block;
		margin: 0 auto 8px;
	}
	.features h3 {
		margin: 0 0 6px;
		font-size: 16px;
	}
	.features p {
		margin: 0;
		font-size: 14px;
		line-height: 1.45;
		color: var(--muted);
	}
	@media (max-width: 900px) {
		.features ul {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}
	@media (max-width: 520px) {
		.features ul {
			grid-template-columns: 1fr;
		}
	}

	.foot {
		margin-top: 28px;
		font-size: 13px;
		color: var(--muted);
		text-align: center;
	}
	.foot a {
		color: var(--primary);
	}

	@media (max-width: 900px) {
		.grid {
			grid-template-columns: 1fr;
		}
	}
	@media (max-width: 520px) {
		.page {
			padding: 14px 12px 32px;
		}
		.side {
			grid-template-columns: 1fr;
		}
		.demo {
			display: none;
		}
		.big {
			font-size: 30px;
		}
		.facade {
			padding: 14px 12px 0;
		}
		.floor {
			gap: 8px;
		}
		.window {
			height: 56px;
			padding: 0 9px;
		}
		.bars li {
			font-size: 14px;
		}
	}
</style>
