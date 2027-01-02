<script lang="ts">
	import Face from '../Face.svelte';
	import { named } from '../named.ts';
	import type { WolfProps } from './props.ts';

	/** A player's name in a list, beside their own colour. */
	let {
		view,
		who,
		id,
		size = 24,
		note = ''
	}: Pick<WolfProps, 'view' | 'who'> & { id: string; size?: number; /** Goes straight after the name. */ note?: string } = $props();
	const player = $derived(view.players.find((p) => p.id === id));
</script>

<span class="player">
	<Face name={player?.name ?? who(id)} colour={player?.colour ?? -1} {size} />
	<span class="name">{named(view, who)(id)}{note}</span>
</span>

<style>
	.player {
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 9px;
	}
	.name {
		min-width: 0;
		/* Only splits a word that is too long for the whole row. */
		overflow-wrap: break-word;
	}
</style>
