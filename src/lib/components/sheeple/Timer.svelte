<script lang="ts">
	import { onMount } from 'svelte';
	import { play } from '#lib/client/cue.ts';

	let {
		endsAt,
		skew,
		onzero,
		ring = false
	}: {
		endsAt: number;
		skew: number;
		onzero?: () => void;
		/** Sounds when time is nearly up, if this player still has something to do. */
		ring?: boolean;
	} = $props();
	let clock = $state(Date.now());
	// The small offset stops a 10-second timer from starting at 0:11.
	const left = $derived(Math.max(0, Math.ceil((endsAt - clock - skew) / 1000 - 0.2)));
	let done = false;
	let rung = false;

	onMount(() => {
		const tick = setInterval(() => {
			clock = Date.now();
			if (left <= 5 && !rung) {
				rung = true;
				if (ring) play('hurry');
			}
			if (left || done) return;
			done = true;
			onzero?.();
		}, 200);
		return () => clearInterval(tick);
	});
</script>

<div role="timer" aria-label="Time left" class={{ low: left <= 5 }}>
	{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}
</div>

<style>
	div {
		flex-shrink: 0;
		min-width: 64px;
		padding: 6px 14px;
		border-radius: 999px;
		background: var(--timer, var(--ink));
		color: var(--timer-ink, #ffffff);
		text-align: center;
		font: 700 20px var(--title);
		font-variant-numeric: tabular-nums;
	}
	.low {
		background: var(--timer-low, var(--bad));
	}
</style>
