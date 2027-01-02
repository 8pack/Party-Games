<script lang="ts">
	import { tick } from 'svelte';
	import { guideFor } from '#lib/game/guide.ts';
	import { GAMES } from '#lib/game/settings.ts';
	import type { RoomView } from '#lib/game/types.ts';
	import Logo from './Logo.svelte';

	let { view, ondone }: { view: RoomView; ondone: () => void } = $props();
	const steps = $derived(guideFor(view.game, view.settings, view.players.length));
	let want = $state(0);
	// The host can change the settings, and so the steps, while someone reads.
	const at = $derived(Math.min(want, steps.length - 1));
	const step = $derived(steps[at]);
	const last = $derived(at === steps.length - 1);
	let picked = $state<string | null>(null);
	const reply = $derived(step.play?.choices.find((c) => c.name === picked)?.reply);
	let heading: HTMLHeadingElement;

	async function go(to: number) {
		want = to;
		picked = null;
		await tick();
		window.scrollTo(0, 0);
		heading.focus();
	}
</script>

<main class="page">
	<button type="button" class="back" onclick={ondone}>Back to the lobby</button>
	<div class="top">
		<Logo game={view.game} width={64} />
		<div>
			<p class="soft">How to play {GAMES[view.game].name}</p>
			<p class="soft">Step {at + 1} of {steps.length}</p>
		</div>
	</div>
	<div class="bar" aria-hidden="true">
		{#each steps as s, i (s.title)}<span class={{ on: i <= at }}></span>{/each}
	</div>
	<h1 bind:this={heading} tabindex="-1">{step.title}</h1>
	<p class="text">{step.text}</p>
	{#if step.play}
		<div class="card try">
			<h2 id="ask">{step.play.ask}</h2>
			<div class="choices" role="group" aria-labelledby="ask">
				{#each step.play.choices as c (c.name)}
					<button
						type="button"
						class={['choice', { picked: picked === c.name }]}
						aria-pressed={picked === c.name}
						onclick={() => (picked = c.name)}>{c.name}</button
					>
				{/each}
			</div>
			<p class="reply" role="status">{reply ?? ''}</p>
		</div>
	{/if}
	<div class="push pair">
		<button type="button" class="btn plain" disabled={!at} onclick={() => go(at - 1)}>Previous</button>
		<button type="button" class="btn" onclick={() => (last ? ondone() : go(at + 1))}>
			{last ? 'Got it' : 'Next'}
		</button>
	</div>
</main>

<style>
	.top {
		display: flex;
		align-items: center;
		gap: 14px;
		font-size: 15px;
		font-weight: 800;
	}
	.bar {
		display: flex;
		gap: 6px;
	}
	.bar span {
		flex: 1;
		height: 6px;
		border-radius: 3px;
		background: var(--ink);
		opacity: 0.2;
	}
	.bar .on {
		background: var(--main);
		opacity: 1;
	}
	h1 {
		font-size: 30px;
		line-height: 1.15;
	}
	h1:focus {
		outline: none;
	}
	.text {
		font-size: 17px;
		line-height: 1.45;
	}
	.try {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	h2 {
		font-size: 18px;
		line-height: 1.3;
	}
	.choices {
		display: grid;
		gap: 8px;
	}
	.choice {
		min-height: 48px;
		padding: 8px 16px;
		border: 2px solid var(--ink);
		border-radius: 14px;
		background: transparent;
		color: var(--ink);
		text-align: left;
		font: 800 16px var(--text);
	}
	.picked {
		background: var(--main);
		color: var(--main-ink);
	}
	.reply {
		/* Room for a reply, so the buttons below don't jump. */
		min-height: 66px;
		font-size: 15px;
		font-weight: 800;
		line-height: 1.45;
	}
	.btn {
		padding: 8px 12px;
	}
	@media (min-width: 760px) {
		/* The same height for each step, so Next stays under the mouse. */
		main {
			min-height: min(760px, 100dvh - 64px);
		}
		main > .push {
			margin-top: auto;
		}
	}
</style>
