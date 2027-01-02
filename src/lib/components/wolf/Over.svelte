<script lang="ts">
	import Logo from '../Logo.svelte';
	import { hostIs, people, type WolfProps } from './props.ts';
	import Who from '../Who.svelte';

	let { view, game, isHost, act, who, onmore }: WolfProps = $props();
	const end = $derived(game.end!);
	const winner = (id: string) => (id === view.you ? 'You' : (end.winners.find((w) => w.id === id)?.name ?? who(id)));
	const ids = $derived(end.winners.map((w) => w.id));
	const winners = $derived(people(ids, winner));
	const one = $derived(ids.length === 1 && ids[0] !== view.you);
	const standings = $derived.by(() => {
		const list = view.players.filter((p) => p.score !== null).sort((a, b) => b.score! - a.score!);
		// People on the same score share a place.
		return list.map((p) => ({ ...p, place: 1 + list.filter((o) => o.score! > p.score!).length }));
	});
</script>

<div class="a">
	<div class="top">
		<Logo game="wolf" width={130} />
		<p class="soft">Game over after {end.rounds} {end.rounds === 1 ? 'round' : 'rounds'}</p>
		<h1 class={{ long: ids.length > 2 }}>{winners} {one ? 'wins' : 'win'}!</h1>
		{#if ids.length > 1}<p class="soft">{ids.includes(view.you ?? '') ? 'You finished level, so you' : 'They finished level, so they'} share it.</p>{/if}
	</div>
</div>
<div class="b">
	<div class="card">
		<h2>Final standings</h2>
		<ol>
			{#each standings as p (p.id)}
				<li class={{ won: ids.includes(p.id) }}>
					<span class="place">{p.place}. <Who {view} {who} id={p.id} /></span>
					<span>{p.score}</span>
				</li>
			{/each}
		</ol>
	</div>
	<div class="dock">
		<div class={{ pair: isHost && view.hasAwards }}>
			<button type="button" class="btn plain small" onclick={onmore}>{isHost ? 'Change game' : 'More games'}</button>
			{#if isHost && view.hasAwards}
				<button type="button" class="btn plain small" onclick={() => act('awards')}>End-of-night awards</button>
			{/if}
		</div>
		{#if isHost}
			<button type="button" class="btn" onclick={() => act('again')}>Play again</button>
		{:else}
			<p class="note soft" role="status">{hostIs({ view, isHost, who })} can start another game.</p>
		{/if}
	</div>
</div>

<style>
	.top {
		text-align: center;
	}
	.top p {
		font-weight: 800;
	}
	h1 {
		margin: 8px 0;
		font-size: 44px;
		line-height: 1.1;
		overflow-wrap: anywhere;
	}
	.long {
		font-size: 30px;
	}
	h2 {
		font-size: 20px;
	}
	ol {
		list-style: none;
		margin: 8px 0 0;
		padding: 0;
		display: grid;
		gap: 4px;
	}
	li {
		display: flex;
		justify-content: space-between;
		gap: 12px;
		padding: 8px 12px;
		border-radius: 12px;
		font-weight: 800;
	}
	.place {
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.won {
		background: var(--main);
		color: var(--main-ink);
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
