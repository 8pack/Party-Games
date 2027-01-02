<script lang="ts">
	import { onMount } from 'svelte';
	import { ANSWER_MAX } from '#lib/game/names.ts';
	import { alreadySaid, givesAway } from '#lib/game/wolf.ts';
	import { wolfHelp, type WolfSettings } from '#lib/game/settings.ts';
	import Waiting from '../Waiting.svelte';
	import Head from './Head.svelte';
	import { hostIs, type WolfProps } from './props.ts';
	import Said from './Said.svelte';
	import Who from '../Who.svelte';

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
	/** A clue the server turned down, and why. This is how a wolf finds out they typed the word itself. */
	let refused = $state<{ text: string; why: string } | null>(null);
	// This screen only knows the word if you're a sheep.
	const gives = $derived(
		game.card?.role === 'sheep' && givesAway(text, game.card.word)
	);
	const said = $derived(gives ? null : alreadySaid(text, game.clues));
	const problem = $derived(
		gives
			? "You can't use the secret word."
			: said
				? `${who(said.by)} already said "${said.word}". Try another word.`
				: refused?.text === text
					? refused.why
					: ''
	);
	async function send() {
		if (busy || problem || !text.trim()) return;
		busy = true;
		const sent = text;
		const reply = await link.act('clue', { text: sent });
		if (!reply.ok) refused = { text: sent, why: reply.error };
		busy = false;
	}
	function zero() {
		timeUp = true;
		if (myTurn) void send();
	}
	const REST = 1500; // about as long as the sound lasts
	let resting = $state(false);
	function baa() {
		if (resting) return;
		resting = true;
		setTimeout(() => (resting = false), REST);
		void act('baa');
	}
	const talks = $derived((view.settings as WolfSettings).talkTime > 0);
	const next = $derived(
		!last
			? `Start clue round ${game.clueRound + 1}`
			: talks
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
		text="Clue round {game.clueRound} of {game.rounds} · {wolfHelp(game.sees)}"
	/>
	<ul bind:this={list} class={{ crowded: game.playing.length > 8 }}>
		{#each game.playing as id (id)}
			<li class={{ now: id === game.speaker, none: !game.clues[id]?.length }}>
				<span><Who {view} {who} {id} size={game.playing.length > 8 ? 20 : 24} /></span>
				<b>
					{#if game.clues[id]?.length}<Said clues={game.clues[id]} />{/if}
					{#if id === game.speaker}Thinking...{:else if game.gone.includes(id)}Left{:else if !game.clues[id]?.length}Waiting{/if}
				</b>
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
				{#if view.phaseEndsAt !== null}
					{last ? (talks ? 'The talk' : 'The vote') : 'It'} starts by itself when the time runs out.
				{/if}
			</div>
			{#if isHost}
				<button type="button" class="btn" onclick={() => act('goOn')}>{next}</button>
			{:else if view.phaseEndsAt === null}
				<p class="note soft" role="status">Waiting for {hostIs({ view, isHost, who })} to carry on...</p>
			{/if}
		{:else if myTurn}
			{#if game.baas && !timeUp}
				{#key game.baas}
					<div class="baa" role="status">Baa! The flock is waiting for you.</div>
				{/key}
			{/if}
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
			{#if me >= 0}
				<button type="button" class="btn plain small" disabled={resting} onclick={baa}>
					{game.baas ? `Baa! x${game.baas}` : `Baa! at ${who(game.speaker!)}`}
				</button>
			{/if}
			<Waiting {view} {act} ids={[game.speaker ?? '']} all />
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
		flex-shrink: 0;
		max-width: 58%;
	}
	li b {
		min-width: 0;
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		align-items: center;
		gap: 6px 10px;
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
	.baa {
		padding: 10px 16px;
		border-radius: 16px;
		background: var(--main);
		color: var(--main-ink);
		text-align: center;
		font-weight: 800;
	}
	@media (prefers-reduced-motion: no-preference) {
		.baa {
			animation: wiggle 0.5s;
		}
	}
	@keyframes wiggle {
		25% {
			transform: rotate(-2deg);
		}
		50% {
			transform: rotate(2deg) scale(1.03);
		}
		75% {
			transform: rotate(-1deg);
		}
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
