<script lang="ts">
	import Logo from '../Logo.svelte';
	import Head from './Head.svelte';
	import { clueText, people, peopleIn, type WolfProps } from './props.ts';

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
			<Logo game="wolf" width={92} />
			<strong>{voting.voted.length} of {total} votes in</strong>
			{#if missing.length}
				<p>
					Waiting for {missing.length < 4
						? people(missing.map((p) => p.id), who)
						: `${missing.length} players`}.
				</p>
			{/if}
		</div>
	</div>
	<div class="b"></div>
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
					<strong>{p.name}</strong>
					<span>{clueText(game.clues[p.id]) || 'No clue'}</span>
				</button>
			{/each}
		</div>
	</div>
	<div class="b">
		<div class="card mine">Your clues: {clueText(game.clues[view.you ?? '']) || 'None'}</div>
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
		grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
		gap: 10px;
	}
	.tiles button {
		min-width: 0;
		min-height: 104px;
		padding: 10px;
		border: 3px solid var(--card);
		border-radius: 18px;
		background: var(--card);
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 4px;
		overflow-wrap: anywhere;
		font: 800 14px/1.3 var(--text);
	}
	.tiles button[aria-pressed='true'] {
		border-color: #ffffff;
		background: var(--main);
		color: var(--main-ink);
	}
	.tiles span {
		max-width: 100%;
	}
	.tiles strong {
		max-width: 100%;
		font: 700 21px/1.2 var(--title);
	}
	.crowded button {
		min-height: 76px;
	}
	.in {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 6px;
		text-align: center;
		font-size: 15px;
	}
	.in strong {
		font: 700 26px var(--title);
	}
	.mine {
		font-size: 15px;
		overflow-wrap: anywhere;
	}
	.note {
		text-align: center;
		font-size: 14px;
		font-weight: 800;
	}
	@media (max-width: 759px) {
		.crowded {
			grid-template-columns: repeat(auto-fit, minmax(100px, 1fr));
		}
		.crowded strong {
			font-size: 17px;
		}
		.crowded button {
			padding: 8px 6px;
			font-size: 13px;
		}
	}
</style>
