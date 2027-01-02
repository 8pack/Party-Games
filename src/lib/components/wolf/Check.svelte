<script lang="ts">
	import Timer from '../sheeple/Timer.svelte';
	import Chat from '../Chat.svelte';
	import ClueList from './ClueList.svelte';
	import { hostIs, type WolfProps } from './props.ts';

	// The room decides whether a caught wolf's guess is close enough to the word.
	let { view, game, link, isHost, act, who, draft }: WolfProps = $props();
	const checking = $derived(game.checking!);
	const paused = $derived(checking.paused);
	const clock = (ms: number) => {
		const s = Math.ceil(ms / 1000);
		return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
	};
</script>

<div class="a">
	<div>
		<h1>Close enough?</h1>
		<p class="help soft">To count, a guess needs more than half of the votes cast. A tie fails.</p>
	</div>
	<div class="word">The word was <strong>{checking.word}</strong></div>
	{#each checking.guesses as g (g.id)}
		<div class="card ballot">
			<h2 id="guess-{g.id}">{who(g.id)} guessed "{g.text}"</h2>
			<div class="tally soft" role="status">
				<span>{g.yes} yes, {g.no} no</span>
				<span>{g.yes > g.no ? 'Passing' : 'Not passing'}</span>
			</div>
			{#if g.id === view.you}
				<p class="mine">The others decide if this counts.</p>
			{:else}
				<div class="pair" role="group" aria-labelledby="guess-{g.id}">
					{#each [true, false] as same (same)}
						<button
							type="button"
							class={['chip', { picked: g.mine === same }]}
							aria-pressed={g.mine === same}
							onclick={() => act('vote', { id: g.id, same })}>{same ? 'It counts' : "It doesn't"}</button
						>
					{/each}
				</div>
			{/if}
		</div>
	{/each}
	<Chat {view} chat={game.chat} {act} {who} {draft} />
</div>
<div class="b">
	<div class="card">
		<h2>The clues</h2>
		<ClueList {view} {game} {who} />
	</div>
	<div class="dock">
		<div class="clock">
			{#if paused}
				{#if paused.left !== null}<b aria-label="Time left, paused">{clock(paused.left)}</b>{/if}
			{:else if view.phaseEndsAt !== null}
				<Timer endsAt={view.phaseEndsAt} skew={link.skew} />
			{/if}
			<p role="status">
				{paused ? 'Voting is paused. Talk it over!' : 'Ends when time runs out, or once 3 in 4 players agree.'}
			</p>
			{#if isHost}
				<button type="button" class="chip" onclick={() => act(paused ? 'resume' : 'pause')}>
					{paused ? 'Resume' : 'Pause'}
				</button>
			{/if}
		</div>
		{#if isHost}
			<button type="button" class="btn" onclick={() => act('closeVote')}>Close voting</button>
		{:else if paused}
			<p class="mine soft">{hostIs({ view, isHost, who })} can carry on the vote.</p>
		{/if}
	</div>
</div>

<style>
	.word {
		padding: 12px 16px;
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
		font: 700 28px/1.2 var(--title);
	}
	.ballot {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	h2 {
		font-size: 20px;
		line-height: 1.3;
		overflow-wrap: anywhere;
	}
	.tally {
		display: flex;
		justify-content: space-between;
		font-size: 14px;
		font-weight: 800;
	}
	.picked {
		background: var(--main);
		color: var(--main-ink);
	}
	.mine,
	.clock p {
		font-size: 14px;
		font-weight: 800;
		line-height: 1.3;
	}
	.clock {
		min-height: 44px;
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.clock p {
		flex: 1;
		min-width: 0;
	}
	.clock b {
		flex-shrink: 0;
		min-width: 64px;
		padding: 4px 12px;
		border: 2px dashed var(--ink);
		border-radius: 999px;
		text-align: center;
		font: 700 20px var(--title);
	}
</style>
