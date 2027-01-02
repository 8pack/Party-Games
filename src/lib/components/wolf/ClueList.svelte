<script lang="ts">
	import type { RoomView } from '#lib/game/types.ts';
	import type { WolfProps } from './props.ts';
	import Said from './Said.svelte';
	import Who from '../Who.svelte';

	let {
		view,
		game,
		who,
		note
	}: {
		view: RoomView;
		game: WolfProps['game'];
		who: WolfProps['who'];
		/** Something to add under a player's clues. */
		note?: (id: string) => string;
	} = $props();
</script>

<dl>
	{#each game.playing as id (id)}
		{const left = $derived(game.gone.includes(id))}
		{const more = $derived([note?.(id), left ? 'Left the game' : ''].filter(Boolean).join(' · '))}
		<div>
			<dt><Who {view} {who} {id} /></dt>
			<dd>{#if !left || game.clues[id]?.length}<Said clues={game.clues[id]} />{/if}{#if more}<small>{more}</small>{/if}</dd>
		</div>
	{/each}
</dl>

<style>
	dl {
		margin: 0;
		container-type: inline-size;
	}
	div {
		padding: 9px 0;
		display: grid;
		grid-template-columns: minmax(0, 2fr) minmax(0, 5fr);
		align-items: center;
		gap: 12px;
	}
	/* On a phone the clues go under the name, so neither is squeezed. */
	@container (max-width: 460px) {
		div {
			grid-template-columns: minmax(0, 1fr);
			gap: 7px;
		}
	}
	div + div {
		border-top: 1px solid color-mix(in srgb, currentColor 18%, transparent);
	}
	dt {
		overflow-wrap: anywhere;
		font: 700 17px/1.2 var(--title);
	}
	dd {
		min-width: 0;
		margin: 0;
	}
	small {
		display: block;
		margin-top: 5px;
		overflow-wrap: anywhere;
		font-size: 14px;
		font-weight: 800;
	}
</style>
