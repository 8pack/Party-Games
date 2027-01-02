<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { readNotes, saveNotes } from '#lib/client/device.ts';
	import type { RoomLink } from '#lib/client/room.svelte.ts';
	import type { RoomView } from '#lib/game/types.ts';
	import Message from '../Message.svelte';
	import Check from './Check.svelte';
	import Clues from './Clues.svelte';
	import Count from './Count.svelte';
	import Guess from './Guess.svelte';
	import type { WolfProps } from './props.ts';
	import Over from './Over.svelte';
	import Result from './Result.svelte';
	import Reveal from './Reveal.svelte';
	import Side from './Side.svelte';
	import Talk from './Talk.svelte';
	import Vote from './Vote.svelte';
	import WordScreen from './WordScreen.svelte';

	let {
		view,
		link,
		isHost,
		say,
		onmore
	}: {
		view: RoomView;
		link: RoomLink;
		isHost: boolean;
		say: (text: string) => void;
		onmore: () => void;
	} = $props();

	const game = $derived(view.wolf!);
	const phase = $derived(view.phase);
	// On its own, so effects run when it changes and not on every update.
	const dealt = $derived(game.deal);
	const live = $derived(view.settings.mode === 'live');
	const me = $derived(view.players.find((p) => p.id === view.you));
	const ended = $derived(['reveal', 'result', 'over'].includes(phase));
	/** The main part of the screen is already your card. */
	const cardShown = $derived(phase === 'word' || phase === 'spoken');
	const waiting = $derived(!ended && !game.playing.includes(view.you ?? ''));

	async function act(type: string, data: Record<string, unknown> = {}) {
		const reply = await link.act(type, data);
		if (!reply.ok) say(reply.error);
		return reply.ok;
	}
	const who = (id: string) => (id === view.you ? 'You' : (game.names[id] ?? nameOf(id)));
	const nameOf = (id: string) => view.players.find((p) => p.id === id)?.name ?? 'Someone';

	// Notes stay on this device, and go when a new word is dealt.
	let notes = $state(untrack(() => readNotes(view.code, game.deal)));
	let deal = untrack(() => game.deal);
	$effect(() => {
		if (dealt !== deal) {
			deal = dealt;
			notes = '';
			draft.text = '';
		}
		saveNotes(view.code, deal, notes);
	});

	const draft = $state({ text: '' });
	let sheet = $state(false);
	let box = $state<HTMLDivElement>();
	let opener: Element | null = null;
	async function openSide() {
		opener = document.activeElement;
		sheet = true;
		await tick();
		box?.focus();
	}
	function closeSide() {
		sheet = false;
		if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
	}
	// Each new kind of screen starts at the top. Clues change hands too often for that.
	$effect(() => {
		void phase;
		void dealt;
		untrack(() => (sheet = false));
		window.scrollTo(0, 0);
	});
	const shared: WolfProps = $derived({ view, game, link, isHost, live, act, who, onside: openSide, draft, onmore });
</script>

<svelte:window
	onkeydown={(e) => {
		if (e.key === 'Escape' && sheet) closeSide();
	}}
/>

{#if waiting}
	<Message
		game="wolf"
		title={me?.score === null ? 'You made it!' : "You're back!"}
		text="A round is going on, so you'll join at the start of the next one."
		news={live
			? ''
			: me?.score === null
				? "You'll start level with whoever is in last place, so you're still in it."
				: 'Your score is safe.'}
	/>
{:else}
	<main class="play">
		{#if phase === 'word' || phase === 'spoken'}
			{#key view.phaseId}<WordScreen {...shared} />{/key}
		{:else if phase === 'clue' || phase === 'said'}
			{#key view.phaseId}<Clues {...shared} />{/key}
		{:else if phase === 'talk'}
			<Talk {...shared} />
		{:else if phase === 'vote'}
			<Vote {...shared} />
		{:else if phase === 'guess'}
			<Guess {...shared} />
		{:else if phase === 'check'}
			<Check {...shared} />
		{:else if phase === 'point'}
			<Count {...shared} />
		{:else if phase === 'reveal'}
			<Reveal {...shared} />
		{:else if phase === 'result'}
			<Result {...shared} />
		{:else if phase === 'over'}
			<Over {...shared} />
		{/if}
		{#if !ended && phase !== 'guess' && phase !== 'check'}
			<div class="desk-side">
				<Side {game} {who} bind:notes card={!cardShown} />
			</div>
		{/if}
	</main>
	{#if sheet}
		<div class="sheet" role="dialog" aria-label={cardShown ? 'Your notes' : 'Your card and notes'} tabindex="-1" bind:this={box}>
			<Side {game} {who} bind:notes card={!cardShown} />
			<button type="button" class="btn" onclick={closeSide}>Done</button>
		</div>
		<button type="button" class="shade" aria-label="Close" onclick={closeSide}></button>
	{/if}
{/if}

<style>
	.desk-side {
		display: none;
	}
	.sheet {
		position: fixed;
		z-index: 25;
		left: 0;
		right: 0;
		bottom: 0;
		max-height: 100dvh;
		overflow-y: auto;
		padding: 16px 16px max(20px, env(safe-area-inset-bottom));
		border-radius: 24px 24px 0 0;
		background: var(--bg);
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	.sheet:focus {
		outline: none;
	}
	.shade {
		position: fixed;
		inset: 0;
		z-index: 24;
		border: 0;
		background: rgb(8 11 26 / 0.7);
	}
	@media (min-width: 760px) {
		.play {
			max-width: 1160px;
			flex-wrap: wrap;
		}
		.desk-side {
			display: block;
			flex: 1 0 100%;
		}
		.sheet,
		.shade {
			display: none;
		}
	}
	@media (min-width: 1080px) {
		.play {
			max-width: 1320px;
			flex-wrap: nowrap;
		}
		.desk-side {
			flex: 0 0 300px;
		}
	}
</style>
