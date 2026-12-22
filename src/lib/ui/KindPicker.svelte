<script lang="ts">
	import type { UnitKind } from '../core/types.ts';
	import { KIND } from './labels.ts';

	interface Props {
		/** Видовете, които има в сградата. */
		kinds: UnitKind[];
		/** Избраните. undefined — всички, и тези, които се добавят по-късно. */
		value: UnitKind[] | undefined;
		label: string;
	}
	let { kinds, value = $bindable(), label }: Props = $props();

	const on = (k: UnitKind) => !value?.length || value.includes(k);
	function toggle(k: UnitKind) {
		const next = on(k) ? kinds.filter((x) => x !== k && on(x)) : [...kinds.filter(on), k];
		if (!next.length) return;
		value = next.length === kinds.length ? undefined : next;
	}
</script>

<span class="row" role="group" aria-label={label}>
	{#each kinds as k (k)}
		<label class="check small"><input type="checkbox" checked={on(k)} onclick={(e) => { toggle(k); e.currentTarget.checked = on(k); }} /> {KIND[k]}</label>
	{/each}
</span>
