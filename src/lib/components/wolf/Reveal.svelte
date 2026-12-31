<script lang="ts">
	import type { WolfSettings } from '#lib/game/settings.ts';
	import Logo from '../Logo.svelte';
	import Outcome from './Outcome.svelte';
	import { hostIs, type WolfProps } from './props.ts';

	let { view, game, isHost, act, who }: WolfProps = $props();
	const reveal = $derived(game.reveal!);
	const scored = $derived((view.settings as WolfSettings).keepScore && reveal.voted);
	const right = (id: string) => reveal.right.includes(id);
</script>

<div class="a">
	<div class="top">
		<Logo game="wolf" width={130} />
		<Outcome {game} {who} live />
	</div>
	<div class="card centre">
		{reveal.caught.length
			? `${game.wolfCount > 1 ? 'Each caught wolf' : 'The wolf'} gets one guess at the word, out loud.`
			: `${hostIs({ view, isHost, who })} will show the word next.`}
	</div>
	{#if isHost && scored}
		{#each reveal.caught as id (id)}
			<button
				type="button"
				class={['btn small', { plain: !right(id) }]}
				aria-pressed={right(id)}
				onclick={() => act('gotIt', { player: id, on: !right(id) })}
			>
				{right(id)
					? `${who(id)} guessed the word`
					: `Tap if ${who(id) === 'You' ? 'you' : who(id)} got it right`}
			</button>
		{/each}
	{/if}
</div>
<div class="b">
	<div class="dock">
		{#if isHost}
			<button type="button" class="btn" onclick={() => act('showWord')}>Show the word</button>
		{:else}
			<p class="note soft">{hostIs({ view, isHost, who })} shows the word next.</p>
		{/if}
	</div>
</div>

<style>
	.top,
	.centre,
	.note {
		text-align: center;
	}
	.note {
		font-size: 15px;
		font-weight: 800;
	}
</style>
