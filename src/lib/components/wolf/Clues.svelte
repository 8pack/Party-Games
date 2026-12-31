<script lang="ts">
	import { onMount } from 'svelte';
	import { ANSWER_MAX } from '#lib/game/names.ts';
	import { alreadySaid, givesAway } from '#lib/game/wolf.ts';
	import type { WolfSettings } from '#lib/game/settings.ts';
	import Head from './Head.svelte';
	import { clueText, hostIs, type WolfProps } from './props.ts';

	let { view, game, link, isHost, act, who, onside }: WolfProps = $props();
	const done = $derived(view.phase === 'said');
	const last = $derived(game.clueRound >= game.rounds);
	const myTurn = $derived(!done && game.speaker === view.you);
	const now = $derived(game.playing.indexOf(game.speaker ?? ''));
	const me = $derived(game.playing.indexOf(view.you ?? ''));
	const here = (id: string) => view.players.some((p) => p.id === id);
	const between = $derived(game.playing.slice(now + 1, me).filter(here).length);
	const after = $derived(game.playing.slice(now).filter(here).length);
	const missed = $derived(done && game.clues[view.you ?? '']?.[game.clueRound - 1] === null);

	// In a big room, whoever is speaking could be off the screen.
	let list: HTMLUListElement;
	onMount(() => {
		if (game.playing.length > 8) list.querySelector('.now')?.scrollIntoView({ block: 'center' });
	});

	let text = $state('');
	let busy = $state(false);
	let timeUp = $state(false);
	// Only a sheep is told. Telling a wolf would give the word away.
	const gives = $derived(
		game.card?.role === 'sheep' && givesAway(text, game.card.word)
	);
	const said = $derived(gives ? null : alreadySaid(text, game.clues));
	const problem = $derived(
		gives
			? "You can't use the secret word."
			: said
				? `${who(said.by)} already said "${said.word}". Try another word.`
				: ''
	);
	async function send() {
		if (busy || problem || !text.trim()) return;
		busy = true;
		await act('clue', { text });
		busy = false;
	}
	function zero() {
		timeUp = true;
		if (myTurn) void send();
	}
	const line = (id: string) => {
		const said = clueText(game.clues[id]);
		if (id !== game.speaker) return said || 'Waiting';
		return said ? `${said}, thinking...` : 'Thinking...';
	};
	const next = $derived(
		!last
			? `Start clue round ${game.clueRound + 1}`
			: (view.settings as WolfSettings).talkTime
				? 'Talk it over'
				: 'Go to the vote'
	);
</script>

<div class="a">
	<Head
		{view}
		{link}
		{onside}
		onzero={zero}
		ring={myTurn}
		title={done
			? `Round ${game.clueRound} is done`
			: myTurn
				? 'Your turn'
				: `${who(game.speaker!)}'s turn`}
		text="Clue round {game.clueRound} of {game.rounds}"
	/>
	<ul bind:this={list} class={{ crowded: game.playing.length > 8 }}>
		{#each game.playing as id (id)}
			<li class={{ now: id === game.speaker, none: !game.clues[id]?.length }}>
				<span>{who(id)}</span><b>{line(id)}</b>
			</li>
		{/each}
	</ul>
</div>
<div class="b">
	<div class="dock">
		{#if done}
			<div class="card">
				{missed ? 'You ran out of time, so you missed your turn. ' : ''}{last
					? 'That was the last clue round.'
					: 'Everyone gives another clue in the next round.'}
			</div>
			{#if isHost}
				<button type="button" class="btn" onclick={() => act('goOn')}>{next}</button>
			{:else}
				<p class="note soft" role="status">Waiting for {hostIs({ view, isHost, who })} to carry on...</p>
			{/if}
		{:else if myTurn}
			<form
				onsubmit={(e) => {
					e.preventDefault();
					void send();
				}}
			>
				<label for="clue">Your clue</label>
				<!-- svelte-ignore a11y_autofocus -->
				<input
					id="clue"
					type="text"
					bind:value={text}
					maxlength={ANSWER_MAX}
					placeholder="One word or a short phrase"
					autocomplete="off"
					enterkeyhint="send"
					disabled={timeUp}
					autofocus
				/>
				<div class="bad" role="status">{problem}</div>
				<button class="btn" disabled={busy || timeUp || !!problem || !text.trim()}>
					{timeUp ? "Time's up" : 'Give clue'}
				</button>
			</form>
		{:else}
			<div class="card" role="status">
				{me > now
					? `${between ? `${between} more before you.` : "You're next."} Think of your clue while you listen.`
					: `Your turn is done. ${after} ${after === 1 ? 'player' : 'players'} to go.`}
			</div>
		{/if}
	</div>
</div>

<style>
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 8px;
	}
	li {
		min-height: 48px;
		padding: 8px 16px;
		border-radius: 14px;
		background: var(--card);
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 14px;
		font-size: 15px;
		font-weight: 800;
	}
	li span {
		min-width: 25%;
		overflow-wrap: anywhere;
	}
	li b {
		min-width: 0;
		overflow-wrap: anywhere;
		text-align: right;
		font: 600 17px/1.25 var(--title);
	}
	.none {
		color: #b9c1e3;
	}
	.now {
		background: var(--main);
		color: var(--main-ink);
	}
	form {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	label,
	.card,
	.note {
		font-size: 15px;
	}
	label,
	.note {
		font-weight: 800;
	}
	.note {
		text-align: center;
	}
	.bad:empty {
		display: none;
	}
	@media (max-width: 759px) {
		.crowded {
			gap: 5px;
		}
		.crowded li {
			min-height: 40px;
			padding: 5px 14px;
		}
	}
	@media (min-width: 760px) {
		.crowded {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}
</style>
