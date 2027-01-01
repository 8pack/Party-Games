<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { GameId } from '#lib/game/settings.ts';
	import Logo from './Logo.svelte';
	let {
		game,
		title,
		text,
		news = '',
		children
	}: {
		game: GameId | null | undefined;
		title: string;
		text: string;
		news?: string;
		children?: Snippet;
	} = $props();
</script>

<main class="page">
	<div class="top">
		{#if game}<Logo {game} width={130} />{/if}
		<h1 class="big">{title}</h1>
		<p class="soft">{text}</p>
	</div>
	{#if news}<div class="card" role="status">{news}</div>{/if}
	{#if children}<div class="push actions">{@render children()}</div>{/if}
</main>

<style>
	.top {
		text-align: center;
		padding-top: 24px;
	}
	p {
		margin-top: 8px;
		font-size: 16px;
	}
	.card {
		text-align: center;
		font-size: 16px;
		font-weight: 800;
	}
	.actions {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	@media (min-width: 760px) {
		:global(.theme:not(:has(> nav))) .top {
			padding-top: 0;
		}
	}
</style>
