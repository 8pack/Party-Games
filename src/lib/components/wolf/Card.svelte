<script lang="ts">
	import type { WolfView } from '#lib/game/types.ts';
	import Logo from '../Logo.svelte';
	import { people, type WolfProps } from './props.ts';

	let { game, who, small = false }: { game: WolfView; who: WolfProps['who']; small?: boolean } =
		$props();
	// Always face down to start with, so nobody sees it by accident.
	let seen = $state(false);
	// On their own, so other players' moves don't turn the card over.
	const { hidden, deal } = $derived(game);
	$effect(() => {
		// The same when the host shows the word again, or deals a new one.
		void hidden;
		void deal;
		seen = false;
	});
	const card = $derived(game.card);
	const others = $derived(card?.role === 'wolf' ? card.others : undefined);
</script>

{#if game.hidden}
	<div class={['card-face', { small }]}>
		<Logo game="wolf" width={small ? 70 : 120} />
		<strong>Word hidden</strong>
		<span>The host has hidden the word for now.</span>
	</div>
{:else if card}
	<button
		type="button"
		class={['card-face', { small, sheep: seen && card.role === 'sheep', wolf: seen && card.role === 'wolf' }]}
		aria-live="polite"
		onclick={() => (seen = !seen)}
	>
		{#if !seen}
			<Logo game="wolf" width={small ? 70 : 120} />
			<strong>Tap to look</strong>
		{:else if card.role === 'sheep'}
			<span>Category: {card.category}</span>
			<strong>{card.word}</strong>
			<span>Tap to hide</span>
		{:else}
			{#if !small}<Logo game="wolf" width={100} />{/if}
			{#if card.category !== undefined}<span>Category: {card.category}</span>{/if}
			{#if card.hint !== undefined}<span>Hint: you could say "{card.hint}"</span>{/if}
			{#if card.category === undefined && card.hint === undefined}<span>No help this time</span>{/if}
			<strong>{game.wolfCount > 1 ? "You're a wolf" : "You're the wolf"}</strong>
			{#if game.wolfCount > 1}
				<span>
					{others?.length
						? `The other ${others.length > 1 ? 'wolves are' : 'wolf is'} ${people(others, who)}.`
						: `There are ${game.wolfCount} wolves, but you don't know who.`}
				</span>
			{/if}
			<span>Tap to hide</span>
		{/if}
	</button>
{/if}

<style>
	.card-face {
		width: 100%;
		min-height: 300px;
		padding: 24px;
		border: 0;
		border-radius: 24px;
		background: #ffffff;
		color: #12172e;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 8px;
		text-align: center;
		font: 800 15px/1.4 var(--text);
	}
	.small {
		min-height: 150px;
		padding: 14px;
	}
	strong {
		max-width: 100%;
		overflow-wrap: anywhere;
		font: 700 38px/1.15 var(--title);
	}
	.small strong {
		font-size: 26px;
	}
	.sheep {
		background: #ffd86b;
	}
	.wolf {
		background: #ff9b7d;
	}
	@media (min-width: 760px) {
		.card-face:not(.small) {
			min-height: 360px;
		}
	}
</style>
