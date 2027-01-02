<script lang="ts">
	import { untrack } from 'svelte';
	import Who from '../Who.svelte';
	import ThumbsDown from '../ThumbsDown.svelte';
	import BlackSheep from './BlackSheep.svelte';
	import Members from './Members.svelte';
	import { hostName, plural, type RoundProps } from './props.ts';

	let { view, link, game, isHost, act, who }: RoundProps = $props();
	const result = $derived(game.result!);
	const winners = $derived(result.groups.find((g) => g.key === result.won));
	const loner = $derived(result.loner);
	const lonely = $derived(
		result.groups.flatMap((g) => g.members).find((m) => m.player === result.loner)
	);
	let reveal = $state(untrack(() => !!loner));
	const scores = $derived(
		view.players
			.filter((p) => p.score !== null)
			.sort((a, b) => b.score! - a.score!)
	);
	const next = $derived(
		!game.standing
			? 'Next round'
			: 'winner' in game.standing
				? 'See who won'
				: game.tiebreak
					? 'Next tiebreaker'
					: "It's a tie! Carry on"
	);
	function seeResults() {
		reveal = false;
		window.scrollTo(0, 0);
	}
</script>

{#if reveal && loner && lonely}
	<main class="sheep">
		<div class="middle">
			<div class="pop"><BlackSheep width={230} wool="#232A22" /></div>
			<h1>{loner === view.you ? "You're" : `${who(loner)} is`} the Black Sheep!</h1>
			<p class="said">Nobody else said "{lonely.text}".</p>
			<p>
				{loner === view.you ? 'You' : who(loner)} can't win the game until someone else takes over.
			</p>
		</div>
		<button type="button" class="btn ink" onclick={seeResults}>See the results</button>
	</main>
{:else}
	<main class="play">
		<div class="a">
			<div>
				<p class="asked">{game.question}</p>
				<h1>
					{winners
						? `The flock says: ${winners.label}`
						: result.groups.length
							? 'No majority this round'
							: 'Nobody answered'}
				</h1>
				<p class="help">
					{winners
						? `${plural(winners.members.length, 'player wins', 'players win')} a ball of wool.`
						: 'Nobody wins any wool.'}
				</p>
			</div>
			{#each result.groups as g (g.key)}
				{const alone = $derived(!!loner && g.members[0].player === loner)}
				<div class={['card', 'group', { won: g.key === result.won, alone }]}>
					<div><strong>{g.label}</strong><b>{g.key === result.won ? '+1 wool each' : alone ? 'Black Sheep' : 'No wool'}</b></div>
					<div class="said-by"><Members {view} {who} list={g.members} /></div>
				</div>
			{/each}
			{#each result.votedDown as text (text)}
				<p class="soft down">Voted down: {text}</p>
			{/each}
		</div>
		<div class="b">
			<div class="card scores">
				<h2>Scoreboard</h2>
				{#each scores as p (p.id)}
					<div>
						<Who {view} {who} id={p.id} note={p.id === game.blackSheep ? ' (Black Sheep)' : ''} />
						<span>{p.score} wool</span>
					</div>
				{/each}
			</div>
			<ThumbsDown {link} what="question" was={!!view.disliked} />
			<div class="dock">
				{#if isHost}
					<button type="button" class="btn ink" onclick={() => act('next')}>{next}</button>
				{:else}
					<div class="wait" role="status">Waiting for {hostName(view)} to carry on...</div>
				{/if}
			</div>
		</div>
	</main>
{/if}

<style>
	.sheep {
		flex: 1;
		padding: 24px 20px max(20px, env(safe-area-inset-bottom));
		background: #ffc93c;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 14px;
		text-align: center;
	}
	.middle {
		margin: auto 0;
		max-width: 100%;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 14px;
	}
	.sheep h1 {
		max-width: 100%;
		font-size: 38px;
		line-height: 1.1;
		overflow-wrap: anywhere;
	}
	.sheep p {
		max-width: 340px;
		font-size: 15px;
	}
	.sheep .said {
		font-size: 18px;
		font-weight: 800;
		overflow-wrap: anywhere;
	}
	.sheep .btn {
		width: 100%;
		max-width: 420px;
	}
	.ink {
		background: #232a22;
		color: #ffffff;
	}
	.group {
		padding: 10px 14px;
	}
	.group > div:first-child {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		gap: 12px;
	}
	.group strong {
		min-width: 0;
		overflow-wrap: anywhere;
		font: 700 20px/1.3 var(--title);
	}
	.group b {
		flex-shrink: 0;
		font-size: 13px;
		font-weight: 800;
	}
	.said-by {
		margin-top: 4px;
		font-size: 13px;
	}
	.won {
		background: var(--main);
		color: var(--main-ink);
	}
	.alone {
		background: #ffc93c;
	}
	.down {
		font-size: 13px;
		font-weight: 800;
		overflow-wrap: anywhere;
	}
	.scores {
		display: flex;
		flex-direction: column;
		gap: 4px;
		font-size: 14px;
		font-weight: 800;
	}
	h2 {
		font-size: 18px;
	}
	.scores div {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
	}
	.scores div span:last-child {
		flex-shrink: 0;
	}
	@media (min-width: 760px) {
		.sheep h1 {
			font-size: 60px;
		}
		.scores {
			gap: 10px;
			font-size: 16px;
		}
	}
	@media (prefers-reduced-motion: no-preference) {
		.pop {
			animation: pop 0.7s ease-out;
		}
	}
	@keyframes pop {
		from {
			transform: scale(0.3) rotate(-14deg);
		}
		60% {
			transform: scale(1.12) rotate(5deg);
		}
	}
</style>
