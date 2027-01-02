<script lang="ts">
	import Chat from '../Chat.svelte';
	import Who from '../Who.svelte';
	import { hostName, plural, type RoundProps } from './props.ts';

	let { view, game, isHost, act, who, onmore }: RoundProps & { onmore: () => void } = $props();
	const end = $derived(game.end!);
	const draft = $state({ text: '' });
	const winner = $derived(end.winner);
	const standings = $derived.by(() => {
		const list = view.players.filter((p) => p.score !== null).sort((a, b) => b.score! - a.score!);
		// People on the same score share a place.
		return list.map((p) => ({ ...p, place: 1 + list.filter((o) => o.score! > p.score!).length }));
	});
	const wool = $derived(standings.find((p) => p.id === winner?.id)?.score);
</script>

<main>
	<div class="side">
		<div class="result">
			<p>Game over after {plural(end.rounds, 'round', 'rounds')}</p>
			<h1>
				{!winner ? "It's a tie!" : winner.id === view.you ? 'You win!' : `${winner.name} wins!`}
			</h1>
			{#if wool != null}
				<div class="ball"><strong>{wool}</strong>{wool === 1 ? 'ball' : 'balls'} of wool</div>
			{/if}
		</div>
		{#if game.chat}<div class="chat"><Chat {view} chat={game.chat} {act} {who} {draft} /></div>{/if}
	</div>
	<div class="side">
		<div class="table">
			<h2>Final standings</h2>
			<ol>
				{#each standings as p (p.id)}
					<li>
						<span class="place">
							{p.place}. <Who {view} who={() => p.name} id={p.id} note={p.id === game.blackSheep ? ', still the Black Sheep' : ''} />
						</span>
						<span>{p.score}</span>
					</li>
				{/each}
			</ol>
		</div>
		<div class="next">
			{#if isHost}
				<button type="button" class="btn" onclick={() => act('again')}>Play again</button>
				{#if view.hasAwards}
					<button type="button" class="btn more" onclick={() => act('awards')}>End-of-night awards</button>
				{/if}
			{:else}
				<p role="status">{hostName(view)} can start another game.</p>
			{/if}
			<button type="button" class="btn more" onclick={onmore}>{isHost ? 'Change game' : 'More games'}</button>
		</div>
	</div>
</main>

<style>
	main {
		flex: 1;
		padding: 24px 24px max(30px, env(safe-area-inset-bottom));
		background: #232a22;
		color: #ffffff;
		--ring: #ffc93c;
		display: flex;
		flex-direction: column;
		gap: 20px;
	}
	.result {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 20px;
		text-align: center;
	}
	.result p {
		color: #ffc93c;
		font-size: 15px;
		font-weight: 800;
	}
	h1 {
		max-width: 100%;
		font-size: 46px;
		line-height: 1.1;
		overflow-wrap: anywhere;
	}
	.ball {
		width: 168px;
		height: 168px;
		border-radius: 50%;
		background: #ffc93c;
		color: #232a22;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		font-size: 15px;
		font-weight: 800;
	}
	.ball strong {
		font: 700 68px/1 var(--title);
	}
	/* On phones it is one column: the standings, then the chat, then the buttons. */
	.side {
		display: contents;
	}
	.chat {
		order: 1;
		color: #232a22;
		--ring: #232a22;
	}
	.table {
		padding: 8px 18px;
		border-radius: 20px;
		background: #ffffff;
		color: #232a22;
	}
	h2 {
		padding: 10px 0 0;
		font-size: 20px;
	}
	ol {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	li {
		display: flex;
		justify-content: space-between;
		gap: 12px;
		padding: 10px 0;
		font-size: 16px;
		font-weight: 800;
	}
	.place {
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 8px;
	}
	li + li {
		border-top: 1px solid #d8e5cf;
	}
	.btn {
		background: #ffc93c;
		color: #232a22;
	}
	.more,
	.btn.more {
		background: transparent;
		color: inherit;
		border: 2px solid currentColor;
	}
	.chat :global(input) {
		height: 54px;
		padding: 0 16px;
		border: 2px solid #232a22;
		border-radius: 14px;
		background: #ffffff;
		font: 700 17px var(--text);
	}
	.next {
		order: 2;
		margin-top: auto;
		display: flex;
		flex-direction: column;
		gap: 10px;
		text-align: center;
		font-weight: 800;
	}
	@media (min-width: 760px) {
		main {
			flex: none;
			width: 100%;
			max-width: 1240px;
			margin: 0 auto;
			padding: 28px 32px;
			background: none;
			color: inherit;
			--ring: #232a22;
			flex-direction: row;
			align-items: flex-start;
			gap: 24px;
		}
		.side {
			flex: 1;
			min-width: 0;
			display: flex;
			flex-direction: column;
			gap: 20px;
		}
		.next {
			margin-top: 0;
		}
		.result {
			padding: 56px 32px;
			border-radius: 24px;
			background: #232a22;
			color: #ffffff;
		}
		h1 {
			font-size: 64px;
		}
		.btn {
			background: var(--main);
			color: var(--main-ink);
		}
	}
</style>
