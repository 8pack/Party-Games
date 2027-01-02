<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { REACTIONS } from '#lib/game/reactions.ts';
	import type { RoomView } from '#lib/game/types.ts';

	/** Everyone's reactions, floating up the screen. */
	let { view }: { view: RoomView } = $props();
	const LASTS = 2600;
	const MOST_AT_ONCE = 6; // of each, when many arrive together
	const MOST_SHOWN = 40;

	const SHEEP = REACTIONS.find((r) => r.name === 'Sheep')!.emoji;
	/** A baa sends up a sheep. */
	const counts = ({ reactions, wolf }: RoomView) => reactions ?? (wolf?.baas ? [wolf.baas] : []);

	let shown = $state.raw<{ id: number; emoji: string; left: number; delay: number }[]>([]);
	let id = 0;
	const timers = new Set<ReturnType<typeof setTimeout>>();
	// The most seen on this screen so far, in case an older update arrives late.
	let screen = untrack(() => view.phaseId);
	let seen = untrack(() => counts(view));
	$effect(() => {
		const now = counts(view);
		const before = view.phaseId === screen ? seen : [];
		screen = view.phaseId;
		seen = now.map((n, i) => Math.max(n, before[i] ?? 0));
		const fresh = now.flatMap((n, i) =>
			Array.from({ length: Math.max(0, Math.min(MOST_AT_ONCE, n - (before[i] ?? 0))) }, (_, k) => ({
				id: id++,
				emoji: view.reactions ? REACTIONS[i].emoji : SHEEP,
				left: 8 + Math.random() * 84,
				delay: k * 140
			}))
		);
		if (!fresh.length) return;
		untrack(() => (shown = [...shown, ...fresh].slice(-MOST_SHOWN)));
		const gone = new Set(fresh.map((f) => f.id));
		const timer = setTimeout(() => {
			timers.delete(timer);
			shown = shown.filter((f) => !gone.has(f.id));
		}, LASTS + MOST_AT_ONCE * 140);
		timers.add(timer);
	});
	onMount(() => () => timers.forEach(clearTimeout));
</script>

<div class="floats" aria-hidden="true">
	{#each shown as f (f.id)}
		<span style:left="{f.left}%" style:animation-delay="{f.delay}ms" style:animation-duration="{LASTS}ms">{f.emoji}</span>
	{/each}
</div>

<style>
	.floats {
		position: fixed;
		z-index: 19;
		inset: 0;
		overflow: hidden;
		pointer-events: none;
	}
	span {
		position: absolute;
		bottom: 8%;
		translate: -50% 0;
		opacity: 0;
		font-size: clamp(34px, 5vmin, 90px);
		line-height: 1.2;
		animation: rise ease-out;
	}
	@keyframes rise {
		0% {
			opacity: 0;
			transform: translateY(0) scale(0.4);
		}
		12% {
			opacity: 1;
			transform: translateY(-8vh) scale(1.15);
		}
		70% {
			opacity: 1;
		}
		100% {
			opacity: 0;
			transform: translateY(-70vh) rotate(12deg);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		span {
			animation-name: fade;
		}
	}
	@keyframes fade {
		20%,
		70% {
			opacity: 1;
		}
	}
</style>
