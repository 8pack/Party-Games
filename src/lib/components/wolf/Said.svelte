<script lang="ts">
	import Missed from './Missed.svelte';

	/** One player's clues, in order. A turn they missed looks nothing like a clue. */
	let { clues, quiet = false }: { clues: (string | null)[] | undefined; quiet?: boolean } = $props();
	const list = $derived(clues?.length ? clues : [null]);
</script>

<span class="said">
	{#each list as clue, i (i)}
		{#if clue === null}
			<Missed {quiet} />
		{:else}
			<span class="clue">{clue}</span>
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
	.said > .clue {
		min-width: 0;
		padding: 4px 10px;
		border-radius: 10px;
		background: color-mix(in srgb, currentColor 14%, transparent);
		text-align: left;
		overflow-wrap: anywhere;
		font: 800 16px/1.3 var(--text);
	}
</style>
