<script lang="ts">
	import { MISSED, MISSED_NOTE } from '#lib/game/wolf.ts';

	/** A turn nobody gave a clue for. Tapping it, or pointing at it, says what that means. */
	let { quiet = false }: { /** Inside another button, so a tap does that instead. Pointing at it still explains. */ quiet?: boolean } = $props();
	const id = $props.id();
	const WIDTH = 240;
	let button = $state<HTMLButtonElement>();
	let tapped = $state(false);
	let over = $state(false);
	let at = $state({ left: 0, top: 0, above: false });
	const open = $derived(tapped || over);

	/** Under the button, or above it near the bottom of the screen, and never off the side. */
	function place() {
		const box = button!.getBoundingClientRect();
		const room = document.documentElement.clientWidth;
		const above = box.bottom > window.innerHeight * 0.6;
		at = {
			left: Math.max(8, Math.min(box.left + box.width / 2 - WIDTH / 2, room - WIDTH - 8)),
			top: above ? box.top - 6 : box.bottom + 6,
			above
		};
	}
	const shut = () => (tapped = over = false);
</script>

{#snippet label()}
	<svg width="13" height="13" viewBox="0 0 14 14" aria-hidden="true"><circle cx="7" cy="7" r="5.6" /><path d="M7 3.8V7l2.2 1.5" /></svg>
	{MISSED}
{/snippet}

<svelte:window
	onclick={(e) => {
		if (!button?.contains(e.target as Node)) tapped = false;
	}}
	onkeydown={(e) => {
		if (e.key === 'Escape') shut();
	}}
	onscrollcapture={shut}
	onresize={shut}
/>

{#if quiet}
	<span class="missed" title={MISSED_NOTE}>{@render label()}</span>
{:else}
	<button
		type="button"
		class="missed"
		bind:this={button}
		aria-expanded={open}
		aria-describedby={open ? id : undefined}
		onclick={() => {
			place();
			tapped = !tapped;
		}}
		onpointerenter={(e) => {
			if (e.pointerType !== 'mouse') return;
			place();
			over = true;
		}}
		onpointerleave={() => (over = false)}>{@render label()}</button
	>
	{#if open}
		<span class={['tip', { above: at.above }]} role="tooltip" {id} style:left="{at.left}px" style:top="{at.top}px" style:width="{WIDTH}px">
			{MISSED_NOTE}
		</span>
	{/if}
{/if}

<style>
	.missed {
		position: relative;
		min-width: 0;
		padding: 3px 8px;
		border: 1.5px dashed currentColor;
		border-radius: 10px;
		background: none;
		color: inherit;
		display: inline-flex;
		align-items: center;
		gap: 5px;
		opacity: 0.8;
		font: italic 800 13px/1.3 var(--text);
	}
	button.missed {
		cursor: help;
	}
	/* Small to look at, but easy to tap. */
	button.missed::after {
		content: '';
		position: absolute;
		inset: -9px -4px;
	}
	svg {
		flex-shrink: 0;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.6;
		stroke-linecap: round;
	}
	.tip {
		position: fixed;
		z-index: 28;
		padding: 10px 14px;
		border-radius: 12px;
		background: #ffffff;
		color: #151b38;
		box-shadow: 0 6px 24px rgb(0 0 0 / 0.45);
		text-align: left;
		font: 700 14px/1.4 var(--text);
		pointer-events: none;
	}
	.above {
		transform: translateY(-100%);
	}
</style>
