<script lang="ts">
	import { onMount } from 'svelte';
	import { GAMES, otherGame, type GameId } from '#lib/game/settings.ts';
	import JoinForm from './JoinForm.svelte';
	import Logo from './Logo.svelte';

	let { game }: { game: GameId } = $props();
	let screen = $state<'home' | 'create' | 'join'>('home');
	// Until the page has loaded, a tap would be lost.
	let loaded = $state(false);
	onMount(() => void (loaded = true));
	const other = $derived(otherGame(game));
</script>

<svelte:head><title>{GAMES[game].name}</title></svelte:head>

<div class="theme {game}">
	{#if screen === 'home'}
		<main class="page">
			<div class="top">
				<Logo {game} width={190} />
				<h1 class={game}>{GAMES[game].name}</h1>
				<p class="soft">{GAMES[game].about}</p>
			</div>
			<div class="push stack">
				<button class="btn" disabled={!loaded} onclick={() => (screen = 'create')}>
					Create a room
				</button>
				<button class="btn plain" disabled={!loaded} onclick={() => (screen = 'join')}>
					Join with a code
				</button>
			</div>
			<div class="push stack more">
				<h2>More games</h2>
				<a class="card" href="/{other}">
					<Logo game={other} width={60} />
					<span><strong>{GAMES[other].name}</strong>{GAMES[other].about}</span>
				</a>
			</div>
		</main>
	{:else}
		{#key screen}
			<JoinForm {game} kind={screen} onback={() => (screen = 'home')} />
		{/key}
	{/if}
</div>

<style>
	.top {
		text-align: center;
		padding-top: 48px;
	}
	h1 {
		margin-top: 12px;
		font-size: 54px;
		line-height: 1.1;
		background: none;
	}
	h1.wolf {
		font-size: 42px;
	}
	.top p {
		margin-top: 8px;
		font-size: 17px;
	}
	.stack {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	.more {
		gap: 8px;
	}
	h2 {
		font-size: 18px;
	}
	a.card {
		min-height: 76px;
		padding: 10px 16px;
		display: flex;
		align-items: center;
		gap: 14px;
		color: inherit;
		text-decoration: none;
		font-size: 14px;
		line-height: 1.35;
	}
	strong {
		display: block;
		font: 700 18px/1.3 var(--title);
	}
	@media (min-width: 760px) {
		.top {
			padding-top: 0;
		}
		h1 {
			font-size: 64px;
		}
		h1.wolf {
			font-size: 54px;
		}
	}
</style>
