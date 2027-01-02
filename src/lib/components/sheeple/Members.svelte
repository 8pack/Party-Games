<script lang="ts">
	import Who from '../Who.svelte';
	import type { RoundProps } from './props.ts';

	/** Who said what, or just who, each beside their own colour. Spans only, as it also goes inside buttons. */
	let {
		view,
		who,
		list,
		columns = false
	}: Pick<RoundProps, 'view' | 'who'> & { list: { player: string; text?: string }[]; columns?: boolean } = $props();
</script>

<span class={['members', { columns }]}>
	{#each list as m (m.player)}
		<Who {view} {who} id={m.player} size={20} note={m.text === undefined ? '' : `: ${m.text}`} />
	{/each}
</span>

<style>
	.members {
		min-width: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 5px 14px;
		line-height: 1.3;
	}
	.columns {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 7px 12px;
	}
</style>
