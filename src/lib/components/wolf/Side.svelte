<script lang="ts">
	import type { WolfView } from '#lib/game/types.ts';
	import Card from './Card.svelte';
	import type { WolfProps } from './props.ts';

	let {
		game,
		who,
		notes = $bindable(),
		card = true
	}: { game: WolfView; who: WolfProps['who']; notes: string; card?: boolean } = $props();
	const id = $props.id();
</script>

<div class="side">
	{#if card}<Card {game} {who} small />{/if}
	<div class="card">
		<label for={id}>Notes</label>
		<p class="soft">Only you can see these. They clear with each new word.</p>
		<textarea
			{id}
			bind:value={notes}
			maxlength="2000"
			placeholder="Who sounds like they're guessing?"
		></textarea>
	</div>
</div>

<style>
	.side,
	.card {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	.card {
		gap: 6px;
	}
	label {
		font: 700 20px var(--title);
	}
	p {
		font-size: 13px;
	}
	textarea {
		width: 100%;
		height: 150px;
		padding: 12px;
		border: 0;
		border-radius: 12px;
		resize: vertical;
		background: #ffffff;
		color: #12172e;
		font: 700 16px/1.45 var(--text);
	}
</style>
