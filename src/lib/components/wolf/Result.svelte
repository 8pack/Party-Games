<script lang="ts">
	import type { WolfSettings } from '#lib/game/settings.ts';
	import { hintsGiven } from '#lib/game/wolf.ts';
	import ThumbsDown from '../ThumbsDown.svelte';
	import { named } from '../named.ts';
	import Logo from '../Logo.svelte';
	import Chat from '../Chat.svelte';
	import ClueList from './ClueList.svelte';
	import NewSettings from './NewSettings.svelte';
	import Outcome from './Outcome.svelte';
	import { hostIs, type WolfProps } from './props.ts';
	import Who from '../Who.svelte';

	let { view, link, game, isHost, live, act, who, draft, onmore }: WolfProps = $props();
	const result = $derived(game.result!);
	const reveal = $derived(game.reveal!);
	const many = $derived(reveal.wolves.length > 1);
	const scored = $derived(!live || (view.settings as WolfSettings).keepScore);
	const tally = $derived.by(() => {
		const from: Record<string, string[]> = {};
		for (const [voter, picks] of Object.entries(result.votes))
			for (const id of picks) (from[id] ??= []).push(voter);
		return from;
	});
	const people = (ids: string[]) => ids.map(named(view, who)).join(', ');
	const votesFor = (id: string) =>
		[
			reveal.wolves.includes(id) ? (many ? 'A wolf' : 'The wolf') : '',
			tally[id] ? `${tally[id].length} ${tally[id].length > 1 ? 'votes' : 'vote'}: ${people(tally[id])}` : '',
			reveal.out.includes(id) ? 'Voted out' : ''
		]
			.filter(Boolean)
			.join(' · ');
	const points = $derived(
		view.players.filter((p) => p.score !== null).sort((a, b) => b.score! - a.score!)
	);
</script>

<div class="a">
	<div class="top">
		<Logo game={reveal.caught.length ? 'sheeple' : 'wolf'} width={120} />
		<Outcome {game} {who} {live} />
	</div>
	<div class="word">
		The word was
		<strong>{result.word}</strong>
		{#if result.told}
			<div class="told">
				The {many ? 'wolves were' : 'wolf was'} told:
				{#if result.told.category}<p>Category: {result.told.category}</p>{/if}
				{#each Object.entries(result.told.hints ?? {}) as [id, hint] (id)}
					<p>{many ? (who(id) === 'You' ? 'Your hint' : `${who(id)}'s hint`) : 'Hint'}: you could say "{hint}"</p>
				{/each}
			</div>
		{/if}
	</div>
	<NewSettings title={game.won ? 'New settings for the next game' : 'New settings from the next word'} list={game.news} />
	<div class="thumbs">
		<ThumbsDown {link} what="word" was={!!view.disliked} />
		{#each hintsGiven(result.told) as hint (hint)}
			<ThumbsDown
				{link}
				{hint}
				what={hint === result.told?.category ? 'category' : 'hint'}
				name={hint !== result.told?.category && many}
				was={view.dislikedHints.includes(hint)}
			/>
		{/each}
	</div>
	<Chat {view} chat={game.chat} {act} {who} {draft} />
	{#if !live}
		<div class="card">
			<h2>Clues and votes</h2>
			<ClueList {view} {game} {who} note={votesFor} />
		</div>
	{/if}
</div>
<div class="b">
	{#if scored}
		<div class="card list">
			<h2>Points</h2>
			{#each points as p (p.id)}
				<div>
					<b><Who {view} {who} id={p.id} note={reveal.wolves.includes(p.id) ? ' (wolf)' : ''} /></b>
					<b class="score">{p.score}{result.plus[p.id] ? ` (+${result.plus[p.id]})` : ''}</b>
				</div>
			{/each}
		</div>
	{/if}
	<div class="dock">
		<div class={{ pair: isHost && view.hasAwards }}>
			<button type="button" class="btn plain small" onclick={onmore}>
				{isHost ? 'Change game' : 'More games'}
			</button>
			{#if isHost && view.hasAwards}
				<button type="button" class="btn plain small" onclick={() => act('awards')}>End-of-night awards</button>
			{/if}
		</div>
		{#if isHost}
			<button type="button" class="btn" onclick={() => act('next')}>{game.won ? 'See who won' : 'Next word'}</button>
		{:else}
			<p class="note soft" role="status">{hostIs({ view, isHost, who })} {game.won ? 'shows who won next' : 'starts the next word'}.</p>
		{/if}
	</div>
</div>

<style>
	.top {
		text-align: center;
	}
	.word {
		padding: 14px 16px;
		border-radius: 18px;
		background: var(--main);
		color: var(--main-ink);
		text-align: center;
		font-size: 14px;
		font-weight: 800;
	}
	.told {
		margin-top: 8px;
	}
	.word p {
		margin-top: 2px;
		overflow-wrap: anywhere;
		font-size: 16px;
	}
	.word strong {
		display: block;
		overflow-wrap: anywhere;
		font: 700 30px/1.2 var(--title);
	}
	.thumbs {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 8px;
	}
	.list {
		display: flex;
		flex-direction: column;
		gap: 6px;
		font-size: 15px;
	}
	.list div {
		display: flex;
		justify-content: space-between;
		gap: 12px;
	}
	.list b {
		min-width: 0;
		overflow-wrap: anywhere;
		font-weight: 800;
	}
	.list .score {
		flex-shrink: 0;
	}
	h2 {
		font-size: 20px;
	}
	.dock .btn {
		width: 100%;
	}
	.note {
		text-align: center;
		font-size: 15px;
		font-weight: 800;
	}
</style>
