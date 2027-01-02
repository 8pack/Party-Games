<script lang="ts">
	import { wolfHelp } from '#lib/game/settings.ts';
	import Skip from '../Skip.svelte';
	import Waiting from '../Waiting.svelte';
	import Card from './Card.svelte';
	import Head from './Head.svelte';
	import NewSettings from './NewSettings.svelte';
	import { hostIs, type WolfProps } from './props.ts';

	let { view, game, link, isHost, live, act, who, onside }: WolfProps = $props();
	const many = $derived(game.wolfCount > 1);
	const last = $derived(game.clueRound >= game.rounds);
	const ready = $derived(game.ready ?? []);
	const people = $derived(view.players.filter((p) => game.playing.includes(p.id)));
	const missing = $derived(people.filter((p) => !ready.includes(p.id)));
	const mine = $derived(ready.includes(view.you ?? ''));
	let busy = $state(false);
	async function send(type: string) {
		busy = true;
		await act(type);
		busy = false;
	}
</script>

<div class="a">
	<Head
		{view}
		{link}
		{onside}
		button="Notes"
		title={live ? `Clue round ${game.clueRound} of ${game.rounds}` : 'Your secret word'}
		text="Don't let anyone see your screen."
	/>
	<NewSettings list={game.news} />
	<Card {game} {who} />
	{#if isHost}<Skip what="word" onskip={() => act('skip')} />{/if}
</div>
<div class="b">
	<div class="card tip">
		Everyone gets the same word, except the {many ? 'wolves' : 'wolf'}.
		{#if live}
			Going around the room, say one clue out loud. {who(game.playing[0])}
			{who(game.playing[0]) === 'You' ? 'go' : 'goes'} first.
		{:else}
			{who(game.playing[0])} {who(game.playing[0]) === 'You' ? 'give' : 'gives'} the first clue.
		{/if}
		Prove you know the word without giving it away.
		<p class="help">{wolfHelp(game.sees)}</p>
	</div>
	<div class="dock">
		{#if live}
			{#if isHost}
				<button type="button" class="btn plain small" onclick={() => act(game.hidden ? 'show' : 'hide')}>
					{game.hidden ? 'Show the word on every phone' : 'Hide the word on every phone'}
				</button>
				<button type="button" class="btn" disabled={busy} onclick={() => send('goOn')}>
					{last ? 'Start the voting round' : `Start clue round ${game.clueRound + 1}`}
				</button>
			{:else}
				<p class="note soft">{hostIs({ view, isHost, who })} runs the game. You can take notes.</p>
			{/if}
		{:else}
			<p class="note" role="status">
				{ready.length} of {people.length} ready{mine && missing.length && missing.length < 4
					? `. Waiting for ${missing.map((p) => who(p.id)).join(', ')}`
					: ''}
			</p>
			<Waiting {view} {act} ids={missing.map((p) => p.id)} all={mine} />
			{#if !mine}
				<button type="button" class="btn" disabled={busy} onclick={() => send('ready')}>I'm ready</button>
			{:else if isHost}
				<button type="button" class="btn plain" disabled={busy} onclick={() => send('goOn')}>
					Start the clues now
				</button>
			{:else}
				<div class="card tip centre">Clues start when everyone is ready.</div>
			{/if}
		{/if}
	</div>
</div>

<style>
	.tip {
		font-size: 15px;
	}
	.help {
		margin-top: 8px;
		font-weight: 800;
	}
	.centre,
	.note {
		text-align: center;
	}
	.note {
		font-size: 15px;
		font-weight: 800;
	}
</style>
