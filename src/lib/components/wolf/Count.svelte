<script lang="ts">
	import Face from '../Face.svelte';
	import { named } from '../named.ts';
	import Head from './Head.svelte';
	import { hostIs, type WolfProps } from './props.ts';

	let { view, game, link, isHost, act, who, onside }: WolfProps = $props();
	const counts = $derived(game.counts!);
	const people = $derived(view.players.filter((p) => game.playing.includes(p.id)));
	// Read out loud, "You" could be anyone, so the host gets their name here too.
	const label = (p: { id: string; name: string }) =>
		named(view, () => (p.id === view.hostId ? `${p.name} (Host)` : p.name))(p.id);
	const full = $derived(counts.total >= counts.most);
	const many = $derived(game.wolfCount > 1);
</script>

<div class="a">
	<Head
		{view}
		{link}
		{onside}
		title="Voting round"
		text="Go around the room. Each person says out loud {many
			? `the ${game.wolfCount} people they're voting for`
			: "who they're voting for"}."
	/>
	<p class="total" role="status">{counts.total} of {counts.most} votes in</p>
	<div class={['tiles', { crowded: people.length > 8 }]}>
		{#each people as p (p.id)}
			{const n = $derived(counts.by[p.id] ?? 0)}
			{#if isHost}
				<button
					type="button"
					class={{ some: n }}
					disabled={full || n >= people.length - 1}
					aria-label="Add a vote for {label(p)}. Votes so far: {n}"
					onclick={() => act('addVote', { player: p.id })}
				>
					<span class="face"><Face name={p.name} colour={p.colour} size={people.length > 8 ? 20 : 26} /></span><span>{p.name}<small>{label(p).slice(p.name.length)}</small></span><b>{n}</b>
				</button>
			{:else}
				<div class={{ some: n }}><span class="face"><Face name={p.name} colour={p.colour} size={people.length > 8 ? 20 : 26} /></span><span>{p.name}<small>{label(p).slice(p.name.length)}</small></span><b>{n}</b></div>
			{/if}
		{/each}
	</div>
</div>
<div class="b">
	{#if isHost}<div class="card">Tap a name each time someone votes for them.</div>{/if}
	<div class="dock">
		{#if isHost}
			<button
				type="button"
				class="btn plain small"
				disabled={!counts.total}
				onclick={() => act('undoVote')}>Undo last vote</button
			>
			<button type="button" class="btn" onclick={() => act('goOn')}>End voting</button>
		{:else}
			<p class="note soft">{hostIs({ view, isHost, who })} ends the vote. You can take notes.</p>
		{/if}
	</div>
</div>

<style>
	.total {
		color: var(--main);
		font-size: 16px;
		font-weight: 800;
	}
	.tiles {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
		gap: 8px;
	}
	.tiles > * {
		min-width: 0;
		min-height: 58px;
		padding: 8px 16px;
		border: 0;
		border-radius: 14px;
		background: var(--card);
		color: var(--ink);
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 8px;
		text-align: left;
		font: 700 19px/1.2 var(--title);
	}
	.tiles > .some {
		background: var(--main);
		color: var(--main-ink);
	}
	.tiles span {
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.tiles > * > span:not(.face) {
		flex: 1;
	}
	/* "(You · Host)", small enough to stay in one piece. */
	.tiles small {
		font-size: 0.72em;
	}
	.tiles b {
		font-size: 24px;
	}
	.card,
	.note {
		font-size: 15px;
	}
	.note {
		text-align: center;
		font-weight: 800;
	}
	@media (max-width: 759px) {
		.crowded {
			grid-template-columns: repeat(auto-fill, minmax(128px, 1fr));
		}
		.crowded > * {
			padding: 6px 10px;
			font-size: 15px;
		}
		.crowded b {
			font-size: 20px;
		}
	}
</style>
