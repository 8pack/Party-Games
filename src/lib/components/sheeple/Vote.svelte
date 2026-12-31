<script lang="ts">
	import { hostName, type RoundProps } from './props.ts';

	let { view, game, isHost, act, who }: RoundProps = $props();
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
					<div><dt>{who(a.player)}:</dt> <dd>{a.text}</dd></div>
				{/each}
			</dl>
		</div>
		<div class="dock">
			{#if isHost}
				<div class="pair">
					<button type="button" class="btn plain" onclick={() => act('editMatches')}>Edit matches</button>
					<button type="button" class="btn" onclick={() => act('closeVote')}>Close voting</button>
				</div>
			{:else}
				<p class="soft note">You can change your vote until {hostName(view)} closes voting.</p>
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
	.note {
		text-align: center;
		font-size: 14px;
		font-weight: 800;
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
