<script lang="ts">
	import { MISSED, MISSED_WHY } from '#lib/game/wolf.ts';

	/** One player's clues, in order. A turn they missed looks nothing like a clue. */
	let { clues }: { clues: (string | null)[] | undefined } = $props();
	const list = $derived(clues?.length ? clues : [null]);
</script>

<span class="said">
	{#each list as clue, i (i)}
		{#if clue === null}
			<span class="missed" title={MISSED_WHY}>
				<svg width="13" height="13" viewBox="0 0 14 14" aria-hidden="true"><circle cx="7" cy="7" r="5.6" /><path d="M7 3.8V7l2.2 1.5" /></svg>
				{MISSED}
			</span>
		{:else}
			<span>{clue}</span>
		{/if}
	{/each}
</span>

<style>
	.said {
		min-width: 0;
		display: inline-flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	.said > span {
		min-width: 0;
		padding: 4px 10px;
		border-radius: 10px;
		background: color-mix(in srgb, currentColor 14%, transparent);
		text-align: left;
		overflow-wrap: anywhere;
		font: 800 16px/1.3 var(--text);
	}
	.said > .missed {
		padding: 3px 8px;
		border: 1.5px dashed currentColor;
		background: none;
		display: inline-flex;
		align-items: center;
		gap: 5px;
		opacity: 0.8;
		cursor: help;
		font-size: 13px;
		font-style: italic;
	}
	svg {
		flex-shrink: 0;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.6;
		stroke-linecap: round;
	}
</style>
