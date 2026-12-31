<script lang="ts">
	import type { WolfView } from '#lib/game/types.ts';
	import { clueText, type WolfProps } from './props.ts';

	let { game, who }: { game: WolfView; who: WolfProps['who'] } = $props();
</script>

<dl>
	{#each game.playing as id (id)}
		<div><dt>{who(id)}</dt> <dd>{clueText(game.clues[id]) || 'No clue'}</dd></div>
	{/each}
</dl>

<style>
	dl {
		margin: 0;
		display: flex;
		flex-direction: column;
		gap: 6px;
		font-size: 15px;
	}
	div {
		display: flex;
		justify-content: space-between;
		gap: 12px;
	}
	dt {
		min-width: 25%;
		overflow-wrap: anywhere;
		font-weight: 800;
	}
	dd {
		min-width: 0;
		margin: 0;
		text-align: right;
		overflow-wrap: anywhere;
	}
</style>
