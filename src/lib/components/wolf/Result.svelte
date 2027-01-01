<script lang="ts">
	import type { WolfSettings } from '#lib/game/settings.ts';
	import ThumbsDown from '../ThumbsDown.svelte';
	import Logo from '../Logo.svelte';
	import Outcome from './Outcome.svelte';
	import { hostIs, type WolfProps } from './props.ts';

	let { view, link, game, isHost, live, act, who, onmore }: WolfProps = $props();
	const result = $derived(game.result!);
	const reveal = $derived(game.reveal!);
	const scored = $derived(!live || (view.settings as WolfSettings).keepScore);
	const tally = $derived.by(() => {
		const from: Record<string, string[]> = {};
		for (const [voter, picks] of Object.entries(result.votes))
			for (const id of picks) (from[id] ??= []).push(voter);
		return Object.entries(from).sort((a, b) => b[1].length - a[1].length);
	});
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
	</div>
	<ThumbsDown {link} what="word" was={!!view.disliked} />
	{#if tally.length}
		<div class="card list">
			<h2>Votes</h2>
			{#each tally as [id, voters] (id)}
				<div>
					<b>{who(id)}{reveal.out.includes(id) ? ' (out)' : ''}: {voters.length}</b>
					<span>{voters.map(who).join(', ')}</span>
				</div>
			{/each}
		</div>
	{/if}
</div>
<div class="b">
	{#if scored}
		<div class="card list">
			<h2>Points</h2>
			{#each points as p (p.id)}
				<div>
					<b>{who(p.id)}{reveal.wolves.includes(p.id) ? ' (wolf)' : ''}</b>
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
			<button type="button" class="btn" onclick={() => act('next')}>Next word</button>
		{:else}
			<p class="note soft" role="status">{hostIs({ view, isHost, who })} starts the next word.</p>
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
	.word strong {
		display: block;
		overflow-wrap: anywhere;
		font: 700 30px/1.2 var(--title);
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
	.list span {
		min-width: 0;
		text-align: right;
		overflow-wrap: anywhere;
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
