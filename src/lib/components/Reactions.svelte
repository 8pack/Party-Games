<script lang="ts">
	import type { RoomLink } from '#lib/client/room.svelte.ts';
	import { REACTIONS } from '#lib/game/reactions.ts';

	let { link }: { link: RoomLink } = $props();
	const REST = 600; // enough to stop a phone sending a flood
	let resting = $state(false);
	function send(which: number) {
		if (resting) return;
		resting = true;
		setTimeout(() => (resting = false), REST);
		// Only for fun, so a lost one isn't worth a message.
		void link.act('react', { which });
	}
</script>

<div class="bar" role="group" aria-label="Send a reaction">
	{#each REACTIONS as { emoji, name }, i (name)}
		<button type="button" aria-label={name} title={name} class={{ resting }} onclick={() => send(i)}>{emoji}</button>
	{/each}
</div>

<style>
	.bar {
		display: flex;
		justify-content: center;
		gap: 6px;
		padding: 8px 12px 0;
	}
	button {
		width: 48px;
		height: 44px;
		padding: 0;
		border: 0;
		border-radius: 14px;
		background: var(--card);
		font-size: 22px;
		line-height: 1;
		transition: opacity 0.15s;
	}
	.resting {
		opacity: 0.55;
	}
</style>
