<script lang="ts">
	import { tick } from 'svelte';
	import { COLOURS } from '#lib/game/names.ts';
	import { named } from './named.ts';
	import type { ChatLine, RoomView } from '#lib/game/types.ts';

	let {
		view,
		who,
		chat,
		boxed = false
	}: {
		view: RoomView;
		who: (id: string) => string;
		chat: ChatLine[];
		/** Scrolls on its own, for screens that hold more than the chat. */
		boxed?: boolean;
	} = $props();
	const colourOf = (id: string) => COLOURS[view.players.find((p) => p.id === id)?.colour ?? -1]?.hex;
	let log: HTMLDivElement;

	// Follow the chat, unless someone has scrolled up to read.
	$effect.pre(() => {
		void chat.at(-1)?.id;
		if (!log) return;
		const page = document.documentElement;
		const near =
			log.scrollHeight - log.scrollTop - log.clientHeight < 80 &&
			(boxed || page.scrollHeight - window.scrollY - window.innerHeight < 160);
		if (!near) return;
		void tick().then(() => {
			log.scrollTop = log.scrollHeight;
			if (!boxed) window.scrollTo(0, page.scrollHeight);
		});
	});
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div class={['log', { boxed }]} role="log" aria-label="Chat" tabindex={boxed ? 0 : undefined} bind:this={log}>
	{#each chat as m (m.id)}
		<div
			class={{ mine: m.player === view.you, coloured: colourOf(m.player) }}
			style:background={colourOf(m.player)}
		>
			<span>{named(view, who)(m.player)}</span>{m.text}
		</div>
	{:else}
		<p class="soft">Nobody has said anything yet.</p>
	{/each}
</div>

<style>
	.log {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.log.boxed {
		max-height: 260px;
		overflow-y: auto;
	}
	.log > div {
		flex-shrink: 0;
		align-self: flex-start;
		max-width: 80%;
		padding: 10px 14px;
		border-radius: 16px;
		background: var(--card);
		font-size: 15px;
		line-height: 1.4;
		overflow-wrap: anywhere;
	}
	.boxed > div {
		background: var(--bg);
	}
	.log > div.mine {
		align-self: flex-end;
	}
	.log > div.coloured {
		color: #232a22;
	}
	.log span {
		display: block;
		font-size: 13px;
		font-weight: 800;
	}
	.log p {
		font-size: 15px;
		font-weight: 800;
	}
	@media (min-width: 760px) {
		.log:not(.boxed) {
			max-height: 60vh;
			overflow-y: auto;
		}
	}
</style>
