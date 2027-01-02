<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { cueFor, play, soundsFor, wakeSound } from '#lib/client/cue.ts';
	import { call } from '#lib/client/api.ts';
	import { prefs, readPrefs, setPref } from '#lib/client/prefs.svelte.ts';
	import { RoomLink } from '#lib/client/room.svelte.ts';
	import { stayLit } from '#lib/client/lit.ts';
	import { GAMES } from '#lib/game/settings.ts';
	import { scenesOf } from '#lib/game/tv.ts';
	import { MISSED, wolfCountText } from '#lib/game/wolf.ts';
	import type { RoomView } from '#lib/game/types.ts';
	import Floats from './Floats.svelte';
	import Logo from './Logo.svelte';
	import Qr from './Qr.svelte';
	import Timer from './sheeple/Timer.svelte';

	const SCENE_TIME = 12_000;
	let { code, first, host }: { code: string; first: RoomView; host: string } = $props();
	const link = untrack(() => new RoomLink(code, null, first));
	const view = $derived(link.view!);
	const phaseId = $derived(view.phaseId);
	const scenes = $derived(scenesOf(view));
	let turn = $state(0);
	const scene = $derived(scenes[turn % scenes.length]);
	const cols = $derived.by(() => {
		if (!scene) return 1;
		if (scene.cols) return scene.cols;
		const n = scene.rows.length;
		return n > 12 ? 4 : n > 6 || scene.kind === 'big' ? 3 : 2;
	});
	const names = $derived(view.players.map((p) => p.name));

	onMount(() => {
		const stop = link.start();
		const dark = stayLit();
		// Once the players are back, so is the TV.
		const back = setInterval(async () => {
			if (!link.idle || document.hidden) return;
			const reply = await call<{ idle: boolean }>(`/api/rooms/${code}`);
			if (!reply.ok && reply.status !== 404) return;
			if (reply.ok && reply.data.idle) return;
			link.idle = false;
			link.open();
		}, 30_000);
		return () => {
			clearInterval(back);
			dark();
			stop();
		};
	});
	$effect(() => {
		void phaseId;
		turn = 0;
		const next = setInterval(() => turn++, SCENE_TIME);
		return () => clearInterval(next);
	});

	// A full room with long answers gets smaller text, so nothing runs off the screen.
	let box: HTMLElement;
	function fit() {
		let size = 1;
		do {
			box.style.setProperty('--fit', String(size));
			size -= 0.05;
		} while (box.scrollHeight > box.clientHeight + 1 && size > 0.25);
	}
	$effect(() => {
		void scene;
		void view;
		fit();
	});
	onMount(() => void document.fonts?.ready.then(fit));

	let heard = untrack(() => first);
	$effect(() => {
		soundsFor(view.game);
		const cue = cueFor(heard, view);
		heard = view;
		if (cue) play(cue);
	});
	onMount(readPrefs);
	function flip() {
		setPref('sound', !prefs.sound);
		wakeSound();
		if (prefs.sound) play(view.game === 'wolf' ? 'turn' : 'baa');
	}
</script>

<svelte:head><title>{GAMES[view.game].name} · {code} · TV</title></svelte:head>
<svelte:window onpointerdown={wakeSound} onresize={fit} />

<div class={['theme', 'tv', view.game]}>
	<header>
		<div class="brand"><Logo game={view.game} width={72} />{GAMES[view.game].name}
			{#if view.wolf}<span class="pack">{wolfCountText(view.wolf.wolfCount)}</span>{/if}
		</div>
		{#if scene}
			<div class="side">
				{#if view.phaseEndsAt !== null}
					{#key view.phaseEndsAt}<Timer endsAt={view.phaseEndsAt} skew={link.skew} />{/key}
				{/if}
				{#if !link.gone && !link.idle}
					<div class="late">Scan to join<b>{code}</b></div>
					<div class="corner"><Qr {code} /></div>
				{/if}
			</div>
		{/if}
	</header>
	<main bind:this={box}>
		{#if link.gone}
			<div class="big"><h1>This room has closed</h1><p>Thanks for playing!</p></div>
		{:else if link.idle}
			<div class="big">
				<h1>Still playing?</h1>
				<button type="button" onclick={() => link.carryOn()}>Tap to carry on</button>
			</div>
		{:else if !scene}
			<div class="big join">
				<div class="ways">
					<div>
						<p>Scan this, or go to <b>{host}</b> and join with this code</p>
						<h1>{code}</h1>
					</div>
					<div class="qr"><Qr {code} /></div>
				</div>
				<p class="names">
					{names.length === 1
						? `${names[0]} is in`
						: `${names.slice(0, -1).join(', ')} and ${names.at(-1)} are in`}
				</p>
			</div>
		{:else}
			<div class={scene.kind}>
				<p class="kicker">{scene.kicker}</p>
				<h1 class={{ long: scene.title.length > 60 }}>{scene.title}</h1>
			</div>
			{#if scene.rows.length}
				<ul class={{ crowded: scene.rows.length > 12 }} style:--cols={cols}>
					{#each scene.rows as row, i (i)}
						<li class={[row.mark, { clued: row.clues }]}>
							<span>{row.name}</span>
							{#if row.clues?.length}
								<div class="clues">
									{#each row.clues as clue, n (n)}<i class={{ missed: clue === null }}>{clue ?? MISSED}</i>{/each}
								</div>
							{/if}
							{#if row.text || !row.clues}<b class={{ short: row.text.length < 15 }}>{row.text}</b>{/if}
						</li>
					{/each}
				</ul>
			{/if}
		{/if}
	</main>
	<Floats {view} />
	<footer>
		<span role="status">{link.lost ? 'Trying to reconnect...' : ''}</span>
		<button type="button" onclick={flip}>{prefs.sound ? 'Sound is on' : 'Turn on sound'}</button>
	</footer>
</div>

<style>
	/* Everything is drawn for a 1280 by 720 screen and scaled to fit, on a big TV or a laptop. */
	.tv {
		--u: max(0.45px, min(100vw / 1280, 100dvh / 720));
		--row: #3a4438;
		--accent: #ffc93c;
		--accent-ink: #232a22;
		--ring: #ffffff;
		--timer: #ffffff;
		--timer-ink: #232a22;
		--timer-low: #ffb39c;
		height: 100dvh;
		padding: calc(28 * var(--u)) calc(48 * var(--u)) calc(16 * var(--u));
		gap: calc(16 * var(--u));
		background: #232a22;
		color: #ffffff;
		font-size: calc(26 * var(--u));
	}
	.wolf {
		--row: #2a3263;
		--accent: #ffd86b;
		--accent-ink: #12172e;
		background: #1b2140;
	}
	header,
	footer,
	.side,
	.brand {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: calc(20 * var(--u));
	}
	.brand {
		font: 700 calc(34 * var(--u)) var(--title);
	}
	.brand :global(svg) {
		width: calc(72 * var(--u));
		height: auto;
	}
	.pack {
		padding: calc(4 * var(--u)) calc(18 * var(--u));
		border-radius: 999px;
		background: var(--row);
		color: var(--accent);
		white-space: nowrap;
		font-size: calc(28 * var(--u));
	}
	.side b {
		color: var(--accent);
		font: 700 calc(34 * var(--u)) var(--title);
		letter-spacing: calc(4 * var(--u));
	}
	.side :global([role='timer']) {
		padding: calc(6 * var(--u)) calc(22 * var(--u));
		font-size: calc(40 * var(--u));
	}
	.late {
		text-align: right;
		line-height: 1.2;
	}
	.late b {
		display: block;
		margin-right: calc(-4 * var(--u));
	}
	.corner {
		flex: 0 0 calc(132 * var(--u));
	}
	main {
		flex: 1;
		/* fit() lowers this until everything is on screen */
		--u: calc(max(0.45px, min(100vw / 1280, 100dvh / 720)) * var(--fit, 1));
		min-height: 0;
		overflow-y: auto;
		display: flex;
		flex-direction: column;
		justify-content: safe center;
		gap: calc(24 * var(--u));
	}
	.big {
		text-align: center;
	}
	h1 {
		overflow-wrap: anywhere;
		font-size: calc(54 * var(--u));
	}
	.big h1 {
		max-width: calc(1080 * var(--u));
		margin: calc(8 * var(--u)) auto 0;
		font-size: calc(68 * var(--u));
	}
	h1.long,
	.big h1.long {
		font-size: calc(44 * var(--u));
	}
	.kicker {
		color: var(--accent);
		font: 600 calc(28 * var(--u)) var(--title);
	}
	.join p {
		font: 600 calc(32 * var(--u)) / 1.3 var(--title);
	}
	.join h1 {
		padding-left: calc(26 * var(--u));
		color: var(--accent);
		font-size: calc(170 * var(--u));
		line-height: 1.1;
		letter-spacing: calc(26 * var(--u));
	}
	.ways {
		display: flex;
		justify-content: center;
		align-items: center;
		gap: calc(56 * var(--u));
		margin-bottom: calc(28 * var(--u));
	}
	.ways > div:first-child {
		max-width: calc(700 * var(--u));
	}
	.qr {
		flex: 0 0 calc(330 * var(--u));
	}
	.join .names {
		font-size: calc(28 * var(--u));
		overflow-wrap: anywhere;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(var(--cols), minmax(0, 1fr));
		gap: calc(12 * var(--u));
	}
	li {
		min-width: 0;
		padding: calc(14 * var(--u)) calc(22 * var(--u));
		border-radius: calc(18 * var(--u));
		background: var(--row);
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: calc(16 * var(--u));
		font: 600 calc(28 * var(--u)) / 1.25 var(--title);
	}
	li > :not(.clues) {
		min-width: 0;
		overflow-wrap: anywhere;
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 3;
		line-clamp: 3;
		overflow: hidden;
	}
	li span {
		min-width: 44%;
	}
	.clued span {
		min-width: 24%;
		max-width: 40%;
	}
	.clues {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-wrap: wrap;
		gap: calc(8 * var(--u));
	}
	.clues i {
		min-width: 0;
		padding: calc(4 * var(--u)) calc(14 * var(--u));
		border: calc(2 * var(--u)) solid transparent;
		border-radius: calc(12 * var(--u));
		background: color-mix(in srgb, currentColor 14%, transparent);
		overflow-wrap: anywhere;
		font-style: normal;
	}
	.clues .missed {
		border: calc(2 * var(--u)) dashed currentColor;
		background: none;
		opacity: 0.75;
		font-size: 0.8em;
		font-style: italic;
	}
	li .short {
		flex-shrink: 0;
		white-space: nowrap;
	}
	li b {
		text-align: right;
		font-weight: 600;
	}
	.crowded {
		gap: calc(8 * var(--u));
	}
	.crowded li {
		padding: calc(8 * var(--u)) calc(14 * var(--u));
		border-radius: calc(14 * var(--u));
		gap: calc(10 * var(--u));
		font-size: calc(20 * var(--u));
	}
	/* A full room says a lot, so names go on top and clues run on like text. */
	.crowded .clued {
		flex-wrap: wrap;
		gap: calc(4 * var(--u)) calc(10 * var(--u));
	}
	.crowded .clued span {
		flex: 1;
		max-width: none;
	}
	.crowded .clues {
		order: 1;
		flex: 1 0 100%;
		display: block;
		line-height: 1.45;
	}
	.crowded .clues i {
		padding: 0 calc(7 * var(--u));
		border-width: calc(1 * var(--u));
		border-radius: calc(6 * var(--u));
		-webkit-box-decoration-break: clone;
		box-decoration-break: clone;
	}
	li.main {
		background: var(--accent);
		color: var(--accent-ink);
	}
	li.white {
		background: #ffffff;
		color: #232a22;
	}
	footer {
		font-size: max(13px, calc(18 * var(--u)));
	}
	button {
		min-height: 44px;
		padding: 0 calc(20 * var(--u));
		border: 0;
		background: transparent;
		text-decoration: underline;
		font: 800 max(13px, calc(18 * var(--u))) var(--text);
	}
	.big button {
		margin-top: calc(24 * var(--u));
		padding: calc(14 * var(--u)) calc(40 * var(--u));
		border-radius: 999px;
		background: var(--accent);
		color: var(--accent-ink);
		text-decoration: none;
		font: 600 calc(32 * var(--u)) var(--title);
	}
</style>
