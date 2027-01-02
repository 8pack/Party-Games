<script lang="ts">
	import { MISSED_NOTE } from '#lib/game/wolf.ts';
	import Face from '../Face.svelte';
	import Waiting from '../Waiting.svelte';
	import ClueList from './ClueList.svelte';
	import Head from './Head.svelte';
	import { anyMissed, people, peopleIn, type WolfProps } from './props.ts';
	import Said from './Said.svelte';

	let { view, game, link, act, who, onside }: WolfProps = $props();
	const others = $derived(
		view.players.filter((p) => game.playing.includes(p.id) && p.id !== view.you)
	);
	const many = $derived(game.wolfCount > 1);
	const wanted = $derived(Math.min(game.wolfCount, others.length));
	const voting = $derived(game.voting!);
	const voted = $derived(voting.voted.includes(view.you ?? ''));
	const missing = $derived(
		view.players.filter((p) => game.playing.includes(p.id) && !voting.voted.includes(p.id))
	);
	const total = $derived(missing.length + voting.voted.length);

	let chosen = $state<string[]>([]);
	// Someone who has left can't be voted for any more.
	const picks = $derived(chosen.filter((id) => others.some((p) => p.id === id)));
	const need = $derived(wanted - picks.length);
	let busy = $state(false);
	let timeUp = $state(false);

	function pick(id: string) {
		if (picks.includes(id)) chosen = picks.filter((x) => x !== id);
		else if (wanted === 1) chosen = [id];
		else if (need > 0) chosen = [...picks, id];
	}
	async function send() {
		if (busy || voted || !picks.length) return;
		busy = true;
		await act('vote', { picks });
		busy = false;
	}
	function zero() {
		timeUp = true;
		void send(); // whatever is picked counts
	}
</script>

{#if voted}
	<div class="a">
		<Head
			{view}
			{link}
			{onside}
			title="Your vote is in"
			text="You voted for {peopleIn(voting.mine ?? [], who)}."
		/>
		<div class="card in" role="status">
			<strong>{voting.voted.length} of {total} votes in</strong>
			{#if missing.length}
				<p>
					Waiting for {missing.length < 4
						? people(missing.map((p) => p.id), who)
						: `${missing.length} players`}.
				</p>
			{/if}
		</div>
		<Waiting {view} {act} ids={missing.map((p) => p.id)} all />
	</div>
	<div class="b">
		<div class="card">
			<h2>The clues</h2>
			<ClueList {view} {game} {who} note={(id) => (voting.mine?.includes(id) ? 'You voted for them' : '')} />
		</div>
	</div>
{:else}
	<div class="a">
		<Head
			{view}
			{link}
			{onside}
			onzero={zero}
			ring
			title={many ? `Pick ${wanted} wolves` : "Who's the wolf?"}
			text="Votes stay hidden until everyone is in. {many
				? `The ${game.wolfCount} with the most votes are out.`
				: 'A tie lets the wolf get away.'}"
		/>
		<div class={['tiles', { crowded: others.length > 7 }]}>
			{#each others as p (p.id)}
				<button
					type="button"
					aria-pressed={picks.includes(p.id)}
					disabled={timeUp}
					onclick={() => pick(p.id)}
				>
					<Face name={p.name} colour={p.colour} size={38} />
					<span class="who">
						<strong>{p.name}</strong>
						<Said clues={game.clues[p.id]} quiet />
					</span>
					<svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
						<circle cx="14" cy="14" r="12" />
						{#if picks.includes(p.id)}<path d="M8.5 14.5l3.8 3.8 7.4-8" />{/if}
					</svg>
				</button>
			{/each}
		</div>
		{#if anyMissed(game)}<p class="soft why">{MISSED_NOTE}</p>{/if}
	</div>
	<div class="b">
		<div class="card mine"><b>Your clues</b> <Said clues={game.clues[view.you ?? '']} /></div>
		<div class="dock">
			<p class="soft note" role="status">{voting.voted.length} of {total} votes in</p>
			<button type="button" class="btn" disabled={need > 0 || busy || timeUp} onclick={send}>
				{timeUp
					? "Time's up"
					: need > 0
						? !many
							? 'Pick a player'
							: picks.length
								? `Pick ${need} more`
								: `Pick ${need} players`
						: picks.length < 3
							? `Vote for ${people(picks, who)}`
							: `Lock in ${picks.length} votes`}
			</button>
		</div>
	</div>
{/if}

<style>
	.tiles {
		display: grid;
		gap: 10px;
	}
	.tiles button {
		min-width: 0;
		min-height: 76px;
		padding: 10px 14px;
		border: 3px solid var(--card);
		border-radius: 18px;
		background: var(--card);
		display: flex;
		align-items: center;
		gap: 14px;
		text-align: left;
	}
	.tiles button[aria-pressed='true'] {
		border-color: #ffffff;
		background: var(--main);
		color: var(--main-ink);
	}
	.who {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.tiles strong {
		overflow-wrap: anywhere;
		font: 700 20px/1.2 var(--title);
	}
	.tiles svg {
		flex-shrink: 0;
		fill: none;
		stroke: currentColor;
		stroke-width: 2.4;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.crowded {
		gap: 8px;
	}
	.crowded button {
		min-height: 64px;
		padding: 7px 12px;
	}
	.in {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 4px;
		text-align: center;
		font-size: 15px;
	}
	.in strong {
		font: 700 26px var(--title);
	}
	h2 {
		margin-bottom: 4px;
		font-size: 20px;
	}
	.mine {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 10px;
		font-size: 15px;
	}
	.why {
		font-size: 13px;
	}
	.note {
		text-align: center;
		font-size: 14px;
		font-weight: 800;
	}
	@media (min-width: 760px) {
		.tiles {
			grid-template-columns: repeat(auto-fit, minmax(270px, 1fr));
		}
	}
</style>
