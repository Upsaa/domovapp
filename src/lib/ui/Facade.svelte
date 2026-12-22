<script lang="ts">
	import type { Account, Status } from '../core/ledger.ts';
	import type { Book } from '../core/types.ts';
	import { STATUS_SIGN, STATUS_TEXT } from './labels.ts';

	interface Props {
		book: Book;
		accounts: Map<string, Account>;
		selected?: string | null;
		filter?: 'all' | Status;
		/** Показва само този вход. */
		entrance?: string;
		onselect?: (unitId: string) => void;
		/** Имоти с невнесена годишна вноска след срока — оранжева точка (RG-23). */
		marked?: Set<string>;
	}
	let { book, accounts, selected = null, filter = 'all', entrance = 'all', onselect, marked }: Props = $props();

	const blocks = $derived(
		book.entrances.filter((e) => entrance === 'all' || e.id === entrance).map((e) => {
			const units = book.units.filter((u) => u.entranceId === e.id);
			const floors = [...new Set(units.map((u) => u.floor))].sort((a, b) => b - a);
			const building = book.buildings.find((b) => b.id === e.buildingId);
			return {
				id: e.id,
				title: book.entrances.length > 1 || book.buildings.length > 1 ? `${building?.name ?? ''}, вход ${e.name}` : '',
				floors: floors.map((f) => ({ floor: f, units: units.filter((u) => u.floor === f) }))
			};
		})
	);
	const statusOf = (id: string): Status => accounts.get(id)?.status ?? 'paid';
</script>

<div class="facades">
	{#each blocks as b (b.id)}
		<div class="block">
			{#if b.title}<p class="btitle">{b.title}</p>{/if}
			<div class="roof" aria-hidden="true"></div>
			<div class="facade">
				{#each b.floors as f (f.floor)}
					<div class="floor">
						<span class="fno" aria-hidden="true">{f.floor}</span>
						<div class="wins">
							{#each f.units as u (u.id)}
								<button
									class={['win', statusOf(u.id), filter !== 'all' && filter !== statusOf(u.id) && 'dim', selected === u.id && 'sel']}
									aria-label="Имот {u.number}: {STATUS_TEXT[statusOf(u.id)]}{marked?.has(u.id) ? ', годишната вноска не е внесена' : ''}"
									aria-pressed={selected === u.id}
									onclick={() => onselect?.(u.id)}
								>
									<span class="no">{u.number}</span><span class="sg" aria-hidden="true">{STATUS_SIGN[statusOf(u.id)]}</span>{#if marked?.has(u.id)}<span class="dot" aria-hidden="true"></span>{/if}
								</button>
							{/each}
						</div>
					</div>
				{/each}
				<div class="door" aria-hidden="true"></div>
			</div>
		</div>
	{/each}
</div>

<style>
	.dot {
		position: absolute;
		top: 4px;
		right: 4px;
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: var(--accent);
		box-shadow: 0 0 0 2px #fff;
	}
	.facades {
		display: flex;
		flex-wrap: wrap;
		gap: 22px;
		justify-content: center;
	}
	.block {
		flex: 1 1 300px;
		max-width: 460px;
	}
	.btitle {
		margin: 0 0 8px;
		font-size: 14px;
		font-weight: 600;
		text-align: center;
	}
	.roof {
		height: 34px;
		margin: 0 -12px;
		background: var(--aqua-tint);
		clip-path: polygon(50% 0, 100% 100%, 0 100%);
	}
	.facade {
		border: 3px solid var(--aqua);
		border-top: 0;
		border-radius: 0 0 16px 16px;
		padding: 14px 14px 0;
		background: #fff;
	}
	.floor {
		display: grid;
		grid-template-columns: 18px 1fr;
		align-items: center;
		gap: 8px;
		margin-bottom: 8px;
	}
	.fno {
		font-size: 11px;
		color: var(--muted);
		text-align: center;
	}
	.wins {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(58px, 1fr));
		gap: 7px;
	}
	.win {
		height: 46px;
		border-radius: 11px;
		border: 2px solid transparent;
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 0 8px;
		cursor: pointer;
		transition: opacity 0.2s;
		position: relative;
	}
	.win .no {
		font-weight: 600;
		font-size: 15px;
	}
	.win .sg {
		font-weight: 700;
		font-size: 13px;
	}
	.win.paid {
		background: var(--aqua);
		border-color: var(--aqua-line);
	}
	.win.owes {
		background: var(--due-tint);
		border-color: var(--due);
		color: var(--due);
	}
	.win.exempt {
		background: var(--off);
		border-color: #d5dedf;
		color: var(--muted);
	}
	.win.dim {
		opacity: 0.22;
	}
	.win.sel {
		box-shadow:
			0 0 0 2px #fff,
			0 0 0 4px var(--ink);
	}
	.door {
		width: 52px;
		height: 58px;
		margin: 4px auto 0;
		background: var(--primary);
		border-radius: 9px 9px 0 0;
	}
</style>
