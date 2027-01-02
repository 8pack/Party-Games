<script lang="ts">
	import Face from '../Face.svelte';
	import { named } from '../named.ts';
	import type { SheepleSettings } from '#lib/game/settings.ts';
	import { hostName, type RoundProps } from './props.ts';

	let { view, game, isHost, act, who }: RoundProps = $props();
	const level = $derived(game.standing && 'tie' in game.standing ? game.standing.tie : []);
	const goal = $derived((view.settings as SheepleSettings).goal);
	const score = (id: string) => view.players.find((p) => p.id === id)?.score;
</script>

<main class="page">
	<div class="top">
		<p class="soft">First to {goal} wins, but...</p>
		<h1 class="big">It's a tie!</h1>
	</div>
	<div class="pair">
		{#each level as id (id)}
			<div class="player">
				<div class="face"><Face name={view.players.find((p) => p.id === id)?.name ?? ''} colour={view.players.find((p) => p.id === id)?.colour ?? -1} size={40} /></div>
				<strong>{named(view, who)(id)}</strong>
				<b>{score(id)}</b>
				<span>balls of wool</span>
			</div>
		{/each}
	</div>
	<div class="card">
		Everyone keeps playing, one question at a time. The first of them to pull ahead wins.
	</div>
	{#if isHost}
		<button type="button" class="btn push" onclick={() => act('next')}>Ask the tiebreaker</button>
	{:else}
		<div class="wait push" role="status">Waiting for {hostName(view)} to ask the tiebreaker...</div>
	{/if}
</main>

<style>
	.top {
		text-align: center;
	}
	.player {
		padding: 22px 10px;
		border-radius: 22px;
		background: #ffc93c;
		text-align: center;
		font-size: 14px;
		font-weight: 800;
		overflow-wrap: anywhere;
	}
	.face {
		margin-bottom: 8px;
		display: flex;
		justify-content: center;
	}
	strong {
		display: block;
		font: 700 26px/1.2 var(--title);
	}
	b {
		display: block;
		font: 700 60px/1.1 var(--title);
	}
	@media (max-width: 374px) {
		strong {
			font-size: 19px;
		}
	}
</style>
