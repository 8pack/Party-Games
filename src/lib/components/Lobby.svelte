<script lang="ts">
	import { dev } from '$app/env';
	import { copyText } from '#lib/client/copy.ts';
	import type { RoomLink } from '#lib/client/room.svelte.ts';
	import {
		GAMES,
		packNames,
		startProblem,
		wolfGoal,
		wolfHelp,
		wolvesFor,
		timeText,
		waitingFor,
		type SheepleSettings,
		type WolfSettings
	} from '#lib/game/settings.ts';
	import type { RoomView } from '#lib/game/types.ts';
	import Face from './Face.svelte';
	import Logo from './Logo.svelte';
	import Qr from './Qr.svelte';
	import Segments from './Segments.svelte';
	import SoundButton from './SoundButton.svelte';

	let {
		view,
		link,
		isHost,
		say,
		onsettings,
		onedit,
		onhow,
		oninvite
	}: {
		view: RoomView;
		link: RoomLink;
		isHost: boolean;
		say: (text: string) => void;
		onsettings: () => void;
		onedit: () => void;
		onhow: () => void;
		/** Opens the invite, with a QR code big enough to scan across a table. */
		oninvite: () => void;
	} = $props();

	const me = $derived(view.players.find((p) => p.id === view.you));
	const isAway = (p: RoomView['players'][number]) => !p.connected && p.id !== view.you;
	const wolf = $derived(view.game === 'wolf' ? (view.settings as WolfSettings) : null);
	const live = $derived(view.settings.mode === 'live');
	const wolves = $derived(wolf ? wolvesFor(wolf.wolves, view.players.length) : 0);
	const problem = $derived(startProblem(view.game, view.players.length));
	const waiting = $derived(waitingFor(view.game, view.players.length));
	async function awards() {
		const reply = await link.act('awards');
		if (!reply.ok) say(reply.error);
	}
	let starting = $state(false);
	async function start() {
		starting = true;
		const reply = await link.act('start');
		starting = false;
		if (!reply.ok) say(reply.error);
	}
	const moved = $derived(view.movedFrom && GAMES[view.movedFrom].name);
	const tagline = $derived(
		moved
			? `Everyone came along from ${moved}. The code is still ${view.code}.`
			: !wolf
			? 'Think like the flock.'
			: wolves > 1
				? `${wolves} of you don't know the word.`
				: "Someone here doesn't know the word."
	);
	const modeText = $derived(
		live
			? 'Same room. The host runs the game, and you give clues and vote out loud.'
			: 'Play from anywhere. Clues and votes happen on screen.'
	);
	const summary = $derived.by(() => {
		if (wolf) {
			const sees = {
				nothing: 'no help',
				category: 'sees category',
				hint: 'gets a hint',
				both: 'sees category + hint'
			}[wolf.sees];
			return [
				packNames(wolf.packs),
				...(wolfGoal(wolf) ? [`first to ${wolfGoal(wolf)} points`] : []),
				`${wolves} ${wolves > 1 ? 'wolves' : 'wolf'}`,
				sees,
				`${wolf.rounds} clue ${wolf.rounds > 1 ? 'rounds' : 'round'}`,
				`redemption ${wolf.redemption ? 'on' : 'off'}`,
				...(live
					? []
					: [
							`clue ${timeText(wolf.clueTime)}`,
							`talk ${timeText(wolf.talkTime)}`,
							`vote ${timeText(wolf.voteTime)}`
						])
			].join(' · ');
		}
		const s = view.settings as SheepleSettings;
		const time = s.answerTime ? `${timeText(s.answerTime)} to answer` : 'no time limit';
		return `${packNames(s.packs)} · First to ${s.goal} wool · ${live ? 'answers on paper' : time}`;
	});

	// Only in `npm run dev`: pretend players who play by themselves.
	const missing = $derived(Math.max(1, GAMES[view.game].least - view.players.length));
	let adding = $state(false);
	async function addTestPlayers() {
		adding = true;
		const reply = await link.act('testPlayers');
		adding = false;
		if (!reply.ok) say(reply.error);
	}

	/** The player whose X was just pressed, until the host says yes or no. */
	let asking = $state('');
	/** Moves to the question, clear of the Start button that stays at the bottom of a phone. */
	function show(keep: HTMLElement) {
		keep.focus({ preventScroll: true });
		keep.closest('li')!.scrollIntoView({ block: 'nearest' });
	}
	const isTest = (name: string) => dev && name.endsWith(' (test)');
	async function remove(player: string) {
		asking = '';
		const reply = await link.act('remove', { player });
		if (!reply.ok) say(reply.error);
	}

	let copied = $state(false);
	async function copy() {
		const url = `${location.origin}/join/${view.code}`;
		if (!(await copyText(url))) return say(`Copy this link: ${url}`);
		copied = true;
		setTimeout(() => (copied = false), 3000);
	}

	async function setMode(mode: 'online' | 'live') {
		if (mode === view.settings.mode) return;
		const reply = await link.act('settings', { changes: { mode } });
		if (!reply.ok) say(reply.error);
	}
</script>

{#snippet who(p: RoomView['players'][number], ask: boolean)}
	<Face name={p.name} colour={p.colour} size={26} />
	<span>
		{ask ? `Remove ${p.name}?` : p.name}
		{#if ask}<small>They need the code to come back.</small>
		{:else if isAway(p)}<small>Reconnecting...</small>
		{:else if p.id === view.hostId}<small>{p.id === view.you ? 'You · Host' : 'Host'}</small>
		{:else if p.id === view.you}<small>You</small>{/if}
	</span>
{/snippet}
{#snippet people()}
	<ul class={{ crowded: view.players.length > 8, manage: isHost }}>
		{#each view.players as p (p.id)}
			{const ask = $derived(isHost && asking === p.id)}
			<li class={{ away: isAway(p), ask }}>
				{#if p.id === view.you}
					<button type="button" class="me" title="Change your name or colour" onclick={onedit}>
						{@render who(p, false)}
						<svg width="16" height="16" viewBox="0 0 16 16" aria-label="Change your name" role="img"><path d="M2 14l.8-3.4L11 2.4l2.6 2.6-8.2 8.2z" /></svg>
					</button>
				{:else}
					{@render who(p, ask)}
				{/if}
				{#if ask}
					<button type="button" class="chip" onclick={() => (asking = '')} {@attach show}>Keep</button>
					<button type="button" class="chip yes" onclick={() => remove(p.id)}>Yes, remove</button>
				{:else if isHost && p.id !== view.you}
					<button
						type="button"
						class="x"
						aria-label="Remove {p.name}"
						title="Remove"
						onclick={() => (isTest(p.name) ? remove(p.id) : (asking = p.id))}
					>
						<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M1 1l10 10M11 1L1 11" /></svg>
					</button>
				{/if}
			</li>
		{/each}
	</ul>
{/snippet}

{#snippet tools()}
	<div class="tools">
		<button type="button" class="chip" onclick={onhow}>How to play</button>
		<SoundButton game={view.game} />
	</div>
{/snippet}

{#snippet invite()}
	<div class="code">
		<div>
			<div>Friends join with this code</div>
			<strong>{view.code}</strong>
			<button type="button" onclick={copy}>{copied ? 'Link copied' : 'Copy invite link'}</button>
		</div>
		<button type="button" class="qr" title="Make it bigger" onclick={oninvite}>
			<Qr code={view.code} />
			<span>Or scan this</span>
		</button>
	</div>
{/snippet}

{#if isHost}
	<main>
		<div class="a">
			<div class="top">
				<Logo game={view.game} width={110} />
				<h1 class="big">{GAMES[view.game].name}</h1>
				<p class="soft">{tagline}</p>
				{@render tools()}
			</div>
			{@render invite()}
		</div>
		<div class="b">
			<div class="heading">
				<h2>In the room</h2>
				<span class="soft">{view.players.length} of {view.settings.maxPlayers} players</span>
			</div>
			{@render people()}
			{#if dev}
				<button class="btn plain small" disabled={adding} onclick={addTestPlayers}>
					{missing > 1 ? `Add ${missing} test players` : 'Add a test player'}
				</button>
			{/if}
			<Segments
				label="How you're playing"
				options={[
					{ id: 'online', name: 'Online' },
					{ id: 'live', name: 'In person' }
				]}
				value={view.settings.mode}
				onpick={setMode}
			/>
			{#if wolf}<p class="soft note">{modeText}</p>{/if}
			<button type="button" class="card settings" onclick={onsettings}>
				<span>Game settings<small class="soft">{summary}</small></span>
				<b>Change</b>
			</button>
			{#if view.hasAwards}
				<button type="button" class="btn plain small" onclick={awards}>End-of-night awards</button>
			{/if}
			<div class="dock">
				{#if problem}
					<p class="soft note" role="status">{waiting ? `${waiting}. ` : ''}{problem}</p>
				{/if}
				<button class="btn" disabled={!!problem || starting} onclick={start}>Start game</button>
			</div>
		</div>
	</main>
{:else}
	<main class="page">
		<div class="top">
			<Logo game={view.game} width={110} />
			<h1 class="big">{moved ? `Now playing ${GAMES[view.game].name}` : `You're in, ${me?.name}!`}</h1>
			{#if moved}
				<p class="soft">The host changed this room from {moved}. The code is still {view.code}.</p>
			{/if}
			{@render tools()}
		</div>
		{@render people()}
		{#if wolf}<p class="soft note">{wolfHelp(wolf.sees)}</p>{/if}
		<div class="card wait" role="status">{waiting ?? 'Waiting for the host to start'}...</div>
		{@render invite()}
		<button class="btn plain small push" onclick={onedit}>Change my name</button>
	</main>
{/if}

<style>
	main:not(.page) {
		flex: 1;
		width: 100%;
		padding: 16px 20px 0;
		display: flex;
		flex-direction: column;
		gap: 14px;
	}
	.a,
	.b {
		display: flex;
		flex-direction: column;
		gap: 12px;
		min-width: 0;
	}
	.b {
		flex: 1;
	}
	.top {
		text-align: center;
	}
	.top p {
		margin-top: 4px;
		font-size: 15px;
	}
	.tools {
		margin-top: 10px;
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 8px;
	}
	.code {
		background: var(--code-bg);
		color: #ffffff;
		border-radius: 20px;
		padding: 12px;
		display: flex;
		justify-content: space-evenly;
		align-items: center;
		gap: 12px;
		text-align: center;
		font-size: 14px;
	}
	.code strong {
		display: block;
		/* balances the space after the last letter */
		padding-left: 8px;
		font: 700 44px/1.2 var(--title);
		letter-spacing: 8px;
		color: var(--code-ink);
	}
	/* Small phones: a code like WMWM still fits beside the QR code. */
	@media (max-width: 380px) {
		.code strong {
			padding-left: 4px;
			font-size: 34px;
			letter-spacing: 4px;
		}
	}
	.code button:not(.qr) {
		margin-top: 6px;
		min-height: 44px;
		padding: 0 20px;
		border-radius: 999px;
		border: 2px solid #ffffff;
		background: transparent;
		font: 800 14px var(--text);
	}
	.code button:focus-visible {
		outline-color: var(--code-ink);
	}
	.code .qr {
		flex: 0 0 116px;
		padding: 0;
		border: 0;
		background: transparent;
		font: 800 13px var(--text);
	}
	.qr span {
		display: block;
		margin-top: 4px;
	}
	.heading {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
	}
	h2 {
		font-size: 20px;
	}
	.heading span {
		font-size: 14px;
		font-weight: 800;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 8px;
	}
	li {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
		min-height: 48px;
		padding: 8px;
		border-radius: 14px;
		background: var(--card);
		font-size: 14px;
		font-weight: 800;
		line-height: 1.25;
	}
	li > span,
	.me > span {
		min-width: 0;
		overflow-wrap: anywhere;
	}
	/* Your own name fills its card, so anywhere on it can be tapped. */
	.me {
		flex: 1;
		align-self: stretch;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: inherit;
		margin: -8px;
		padding: 8px;
		border: 0;
		border-radius: inherit;
		background: transparent;
		color: inherit;
		font: inherit;
		text-align: left;
	}
	.me svg {
		flex-shrink: 0;
		margin: 0 4px 0 auto;
		fill: none;
		stroke: var(--soft);
		stroke-width: 1.8;
		stroke-linejoin: round;
	}
	.me:hover svg {
		stroke: var(--ink);
	}
	li.away :global(> span:first-child) {
		opacity: 0.5;
	}
	li small {
		display: block;
		font-size: 12px;
		color: var(--soft);
	}
	ul.crowded {
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 6px;
	}
	.crowded li {
		gap: 6px;
		padding: 6px;
		font-size: 13px;
	}
	.crowded .me {
		position: relative;
		margin: -6px;
		padding: 6px;
	}
	/* Three to a row leaves no space beside a long name, so the pencil goes by "You". */
	.crowded:not(.manage) .me svg {
		position: absolute;
		right: 8px;
		bottom: 7px;
		width: 13px;
		margin: 0;
	}
	/* The host's list needs room for each X. */
	.manage {
		grid-auto-flow: dense;
	}
	.manage.crowded {
		grid-template-columns: repeat(2, minmax(0, 1fr));
	}
	.manage.crowded li {
		min-height: 40px;
		padding: 2px 2px 2px 6px;
	}
	.manage.crowded .me {
		margin: -2px -2px -2px -6px;
		padding: 2px 2px 2px 6px;
	}
	li.ask {
		scroll-margin: 80px 0 150px;
		grid-column: 1 / -1;
	}
	.ask > span {
		flex: 1;
	}
	.ask .chip {
		flex-shrink: 0;
		padding: 0 12px;
	}
	.ask .yes {
		border-color: #b3261e;
		background: #b3261e;
		color: #ffffff;
	}
	.x {
		flex-shrink: 0;
		width: 36px;
		height: 36px;
		margin-left: auto;
		padding: 0;
		border: 0;
		border-radius: 50%;
		background: transparent;
		color: var(--soft);
	}
	.x:hover {
		color: var(--ink);
	}
	.x path {
		stroke: currentColor;
		stroke-width: 2.5;
		stroke-linecap: round;
	}
	.note {
		font-size: 14px;
		line-height: 1.4;
	}
	.settings {
		width: 100%;
		min-height: 60px;
		border: 0;
		text-align: left;
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 12px;
		font-weight: 800;
		font-size: 15px;
	}
	.settings small {
		display: block;
		font-size: 13px;
		font-weight: 700;
	}
	.settings b {
		font-size: 14px;
		color: var(--link);
	}
	.dock {
		margin-top: auto;
		position: sticky;
		bottom: 0;
		padding: 12px 0 max(20px, env(safe-area-inset-bottom));
		background: var(--bg);
		display: flex;
		flex-direction: column;
		gap: 8px;
		text-align: center;
	}
	.wait {
		text-align: center;
		font-size: 16px;
		font-weight: 800;
	}
	@media (min-width: 760px) {
		main:not(.page) {
			max-width: 1160px;
			margin: 0 auto;
			padding: 36px 32px;
			flex: none;
			flex-direction: row;
			align-items: flex-start;
			gap: 28px;
		}
		.a {
			flex: 1.3;
			gap: 18px;
		}
		.code .qr {
			flex-basis: 170px;
		}
		.b {
			gap: 14px;
		}
		.dock {
			position: static;
			margin-top: 0;
			padding: 0;
		}
	}
</style>
