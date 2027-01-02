<script lang="ts">
	import { named } from '../named.ts';
	import Face from '../Face.svelte';
	import ThumbsDown from '../ThumbsDown.svelte';
	import Skip from '../Skip.svelte';
	import { hostName, sheepNow, type RoundProps } from './props.ts';

	let { view, link, game, isHost, act, who }: RoundProps = $props();
	const marks = $derived(game.marks!);
	const sheep = $derived(sheepNow(game));
</script>

<main class="play">
	<div class="a">
		<div class="question">
			{#if game.tiebreak}<p>Tiebreaker</p>{/if}
			<h1>{game.question}</h1>
		</div>
		<p class="help">
			Write your answer on paper. When everyone is ready, show them all at once.
		</p>
		{#if isHost}<Skip what="question" onskip={() => act('skip')} />{/if}
	</div>
	<div class="b">
		<p class="lead second">
			{isHost
				? 'Give wool to everyone in the biggest group. If just one answer stands alone, mark the Black Sheep.'
				: 'Scores'}
		</p>
		<ul class="second">
			{#each view.players as p (p.id)}
				{const inRound = $derived(game.playing.includes(p.id))}
				{const won = $derived(marks.won.includes(p.id))}
				<li>
					<Face name={p.name} colour={p.colour} size={28} />
					<span>
						{named(view, who)(p.id)}
						<small class="soft">
							{!inRound
								? 'Joins from the next question'
								: `${p.score} wool${p.id === sheep ? ', Black Sheep' : ''}`}
						</small>
					</span>
					{#if inRound && isHost}
						<button
							type="button"
							class={['chip', { won }]}
							aria-pressed={won}
							aria-label="+1 wool for {named(view, who)(p.id)}"
							onclick={() => act('wool', { player: p.id, on: !won })}>+1 wool</button
						>
						<button
							type="button"
							class={['chip', { dark: p.id === sheep }]}
							aria-pressed={p.id === sheep}
							aria-label="Black Sheep: {named(view, who)(p.id)}"
							onclick={() => act('sheep', { player: p.id, on: p.id !== sheep })}>Black Sheep</button
						>
					{:else if won}
						<b>+1 wool</b>
					{/if}
				</li>
			{/each}
		</ul>
		<ThumbsDown {link} what="question" was={!!view.disliked} />
		<div class="dock">
			{#if isHost}
				<button type="button" class="btn" onclick={() => act('next')}>Next question</button>
			{:else}
				<p class="soft note" role="status">{hostName(view)} starts the next question.</p>
			{/if}
		</div>
	</div>
</main>

<style>
	.question {
		padding: 30px 20px;
		border-radius: 24px;
		background: var(--main);
		color: var(--main-ink);
		text-align: center;
	}
	.question p {
		margin-bottom: 6px;
		color: #ffc93c;
		font-size: 14px;
		font-weight: 800;
	}
	.lead {
		font-size: 15px;
		font-weight: 800;
		line-height: 1.4;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	li {
		min-height: 52px;
		padding: 4px 6px 4px 14px;
		border-radius: 14px;
		background: var(--card);
		display: flex;
		align-items: center;
		gap: 8px;
	}
	li > span {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
		font-size: 16px;
		font-weight: 800;
		line-height: 1.25;
	}
	small {
		display: block;
		font-size: 13px;
		font-weight: 700;
	}
	li .chip {
		flex-shrink: 0;
		padding: 0 12px;
		font-size: 13px;
	}
	.chip.won {
		background: #ffc93c;
	}
	li b {
		padding: 4px 12px;
		border-radius: 999px;
		background: #ffc93c;
		font-size: 13px;
	}
	.note {
		text-align: center;
		font-size: 15px;
		font-weight: 800;
	}
	/* On the smallest phones the buttons go under the name. */
	@media (max-width: 374px) {
		li {
			flex-wrap: wrap;
			padding: 10px 12px;
		}
		li > span {
			flex-basis: calc(100% - 44px);
		}
		li .chip {
			flex: 1;
		}
	}
	@media (min-width: 760px) {
		.question {
			padding: 90px 40px;
		}
		.play .question h1 {
			font-size: 48px;
		}
		.play > .a,
		.play > .b {
			flex: 1.2;
		}
		.play > .b {
			flex: 1;
			gap: 10px;
		}
		.play .dock {
			position: sticky;
			padding: 12px 0;
		}
	}
</style>
