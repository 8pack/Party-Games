<script lang="ts">
	import { named } from '../named.ts';
	import type { RoomLink } from '#lib/client/room.svelte.ts';
	import { hostName, type RoundProps } from './props.ts';
	import Timer from './Timer.svelte';

	let { view, link, game, isHost, act, who }: RoundProps & { link: RoomLink } = $props();
	const voting = $derived(game.voting!);
	const paused = $derived(voting.paused);
	const clock = (ms: number) => {
		const s = Math.ceil(ms / 1000);
		return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
	};
	const ends = $derived(
		paused
			? 'Voting is paused. Talk it over!'
			: voting.need !== null
				? `Ends once ${voting.need} of ${voting.voters} agree on every match.`
				: view.phaseEndsAt !== null
					? 'Votes count when time runs out.'
					: `Open until ${isHost ? 'you close' : `${hostName(view)} closes`} voting.`
	);
	const board = $derived(game.board!);
	const answers = $derived(board.groups.flatMap((g) => g.members));
</script>

<main class="play">
	<div class="a">
		<div>
			<p class="asked">{game.question}</p>
			<h1>Same or different?</h1>
			<p class="help">A match needs more than half of the votes cast. A tie fails.</p>
		</div>
		{#each board.matches as m (m.id)}
			<div class="card ballot second">
				<h2 id="match-{m.id}">Is "{m.from}" the same as "{m.to}"?</h2>
				<div class="tally soft" role="status">
					<span>{m.yes} yes, {m.no} no</span>
					<span>{m.yes > m.no ? 'Passing' : 'Not passing'}</span>
				</div>
				{#if isHost}
					<button type="button" class="chip" onclick={() => act('undo', { id: m.id })}>
						Undo this match
					</button>
				{:else}
					<div class="pair" role="group" aria-labelledby="match-{m.id}">
						<button
							type="button"
							class={['chip', { dark: m.mine === true }]}
							aria-pressed={m.mine === true}
							onclick={() => act('vote', { id: m.id, same: true })}>Same answer</button
						>
						<button
							type="button"
							class={['chip', { dark: m.mine === false }]}
							aria-pressed={m.mine === false}
							onclick={() => act('vote', { id: m.id, same: false })}>Different</button
						>
					</div>
				{/if}
			</div>
		{:else}
			<p class="second">No matches left to vote on.</p>
		{/each}
	</div>
	<div class="b">
		<div class="card answers first">
			<h2>Everyone's answers</h2>
			<dl>
				{#each answers as a (a.player)}
					<div><dt>{named(view, who)(a.player)}:</dt> <dd>{a.text}</dd></div>
				{/each}
			</dl>
		</div>
		<div class="dock">
			<div class="clock">
				{#if paused}
					{#if paused.left !== null}<b class="held" aria-label="Time left, paused">{clock(paused.left)}</b>{/if}
				{:else if view.phaseEndsAt !== null}
					<Timer endsAt={view.phaseEndsAt} skew={link.skew} />
				{/if}
				<p role="status">{ends}</p>
				{#if isHost && (paused || voting.need !== null || view.phaseEndsAt !== null)}
					<button type="button" class="chip" onclick={() => act(paused ? 'resume' : 'pause')}>
						{paused ? 'Resume' : 'Pause'}
					</button>
				{/if}
			</div>
			{#if isHost}
				<div class="pair">
					<button type="button" class="btn plain" onclick={() => act('editMatches')}>Edit matches</button>
					<button type="button" class="btn" onclick={() => act('closeVote')}>Close voting</button>
				</div>
			{/if}
		</div>
	</div>
</main>

<style>
	.ballot {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	h2 {
		font-size: 18px;
		line-height: 1.3;
		overflow-wrap: anywhere;
	}
	.tally {
		display: flex;
		justify-content: space-between;
		font-size: 14px;
		font-weight: 800;
	}
	.answers h2 {
		margin-bottom: 6px;
		font-size: 16px;
	}
	dl {
		margin: 0;
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 4px 12px;
		font-size: 14px;
	}
	dl div {
		min-width: 0;
		overflow-wrap: anywhere;
	}
	dt {
		display: inline;
		font-weight: 800;
	}
	dd {
		display: inline;
		margin: 0;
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
		font-size: 14px;
		font-weight: 800;
		line-height: 1.3;
	}
	.held {
		flex-shrink: 0;
		min-width: 64px;
		padding: 4px 12px;
		border: 2px dashed var(--ink);
		border-radius: 999px;
		text-align: center;
		font: 700 20px var(--title);
	}
	.dock .btn {
		padding: 8px 12px;
		font-size: 17px;
	}
	@media (min-width: 760px) {
		h2 {
			font-size: 22px;
		}
		.answers h2 {
			font-size: 20px;
		}
	}
</style>
