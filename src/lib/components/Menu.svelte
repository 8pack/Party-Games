<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { play, wakeSound, type Cue } from '#lib/client/cue.ts';
	import { prefs, readPrefs, setPref } from '#lib/client/prefs.svelte.ts';
	import type { RoomLink } from '#lib/client/room.svelte.ts';
	import { RULES } from '#lib/game/rules.ts';
	import { betweenRounds } from '#lib/game/engine.ts';
	import { wolfCountText } from '#lib/game/wolf.ts';
	import { GAMES, otherGame, wolfGoal, type GameId, type SheepleSettings, type WolfSettings } from '#lib/game/settings.ts';
	import type { RoomView } from '#lib/game/types.ts';
	import Face from './Face.svelte';
	import Logo from './Logo.svelte';
	import { named } from './named.ts';
	import Qr from './Qr.svelte';
	import { sheepNow } from './sheeple/props.ts';

	let {
		view,
		link,
		isHost,
		say,
		onsettings,
		onedit,
		onleave
	}: {
		view: RoomView;
		link: RoomLink;
		isHost: boolean;
		say: (text: string) => void;
		onsettings: () => void;
		onedit: () => void;
		/** With a game, goes on to that game's start page. */
		onleave: (type: 'leave' | 'close', to?: GameId) => void;
	} = $props();

	type Panel =
		| 'scores'
		| 'invite'
		| 'players'
		| 'how'
		| 'sound'
		| 'tv'
		| 'more'
		| 'move'
		| 'skip'
		| 'end'
		| 'leave'
		| 'close';
	const wolf = $derived(view.game === 'wolf');
	const TITLES: Record<Panel, string> = $derived({
		// Only the host can move everyone, so only they "change" the game.
		more: isHost ? 'Change game' : 'More games',
		scores: 'Scoreboard',
		invite: 'Invite friends',
		players: 'Players',
		how: 'How to play',
		sound: 'Sound and vibration',
		tv: 'Show on a TV',
		move: isHost ? 'Bring everyone along?' : 'Leave this room?',
		skip: wolf ? 'Skip this word' : 'Skip this question',
		end: 'End game',
		leave: 'Leave game',
		close: 'Close room'
	});
	const WARNINGS: Partial<Record<Panel, string>> = $derived({
		skip: wolf
			? 'Nobody scores, and everyone gets a new word.'
			: 'Everyone gets a new question, and this one scores nothing.',
		end: wolf
			? 'Everyone goes back to the lobby, and the scores are cleared.'
			: 'The game stops here. Whoever is ahead wins, unless they are the Black Sheep.',
		leave: 'The others will carry on without you. You can come back with the same code.',
		close: 'Everyone will be sent out of the room.'
	});
	const other = $derived(otherGame(view.game));
	const short = $derived(Math.max(0, GAMES[other].least - view.players.length));
	const moveText = $derived.by(() => {
		const [from, to] = [GAMES[view.game].name, GAMES[other]];
		if (!isHost)
			return `The others will carry on without you. You can come back with the code ${view.code}.`;
		return `Room ${view.code} will change from ${from} to ${to.name}. The code stays the same.${playing ? ' This ends the current game.' : ''}${short ? ` You'll need ${short} more ${short === 1 ? 'player' : 'players'} to start.` : ''}`;
	});
	const TRY: [Cue, string][] = $derived(
		wolf
			? [
					['turn', 'Your turn'],
					['baa', 'Baaa!'],
					['hurry', 'Time nearly up'],
					['start', 'Next step'],
					['caught', 'Wolf caught'],
					['sheepWin', 'Sheep win'],
					['away', 'Wolf gets away'],
					['wolfWins', 'Wolf wins']
				]
			: [
					['baa', 'Baaa!'],
					['hurry', 'Time nearly up'],
					['start', 'New question'],
					['end', 'Results'],
					['win', 'Game over']
				]
	);
	onMount(readPrefs);
	function flip(name: 'sound' | 'buzz', on: boolean) {
		setPref(name, on);
		wakeSound();
	}
	/** Lets other screens open one part of the menu. */
	export function showPanel(next: 'more' | 'invite' | 'scores') {
		open = true;
		show(next);
	}
	async function awards() {
		const reply = await link.act('awards');
		if (!reply.ok) say(reply.error);
	}
	async function bring() {
		close();
		const reply = await link.act('switch');
		if (!reply.ok) say(reply.error);
	}
	const playing = $derived(!['lobby', 'over', 'awards'].includes(view.phase));
	const inRound = $derived(!betweenRounds(view.phase) || view.phase === 'live');
	const scored = $derived(
		playing &&
			(!wolf || view.settings.mode === 'online' || (view.settings as WolfSettings).keepScore)
	);
	const toWin = $derived(wolf ? wolfGoal(view.settings as WolfSettings) : 0);
	const label = $derived.by(() => {
		if (view.wolf) {
			const points = !scored || me?.score == null ? '' : ` · Points: ${me.score}${toWin ? ` of ${toWin}` : ''}`;
			if (!playing) return '';
			return `Round ${view.wolf.round} · ${wolfCountText(view.wolf.wolfCount)}${points}`;
		}
		const game = view.sheeple;
		if (!game || !playing) return '';
		const { goal } = view.settings as SheepleSettings;
		const wool = me?.score == null ? '' : ` · Your wool: ${me.score} of ${goal}`;
		return (game.tiebreak ? 'Tiebreaker' : `Round ${game.round}`) + wool;
	});
	const scores = $derived(
		view.players.filter((p) => p.score !== null).sort((a, b) => b.score! - a.score!)
	);
	async function confirm() {
		const what = panel!;
		close();
		if (what === 'leave' || what === 'close') return onleave(what);
		const reply = await link.act(what);
		if (!reply.ok) say(reply.error);
	}
	let open = $state(false);
	let panel = $state<Panel | null>(null);
	let asking = $state('');
	let button: HTMLButtonElement;
	let sheet = $state<HTMLDivElement>();
	const me = $derived(view.players.find((p) => p.id === view.you));

	async function focusSheet() {
		await tick();
		sheet?.focus();
	}
	function toggle() {
		open = !open;
		panel = null;
		asking = '';
		if (open) void focusSheet();
	}
	function close() {
		open = false;
		panel = null;
		button.focus();
	}
	function show(next: Panel | null) {
		panel = next;
		asking = '';
		void focusSheet();
	}
	const go = (then: () => void) => () => {
		close();
		then();
	};
	async function manage(type: 'makeHost' | 'remove', player: string) {
		asking = '';
		const reply = await link.act(type, { player });
		if (!reply.ok) say(reply.error);
		void focusSheet();
	}
</script>

<svelte:window
	onkeydown={(e) => {
		if (e.key === 'Escape' && open) close();
	}}
/>

{#snippet item(text: string, act: () => void, danger = false)}
	<button type="button" class={["item", { danger }]} onclick={act}>{text}</button>
{/snippet}

<nav aria-label={GAMES[view.game].name}>
	<div class="brand">
		<Logo game={view.game} width={48} />
		<span class="wide">{GAMES[view.game].name}</span>
	</div>
	<span class="label">
		{#if label && !scored}
			<span class="wide">Room {view.code} ·</span> {label}
		{:else if label}
			<span class="wide">Room {view.code} ·</span>
			<button type="button" class="wool" title="Scoreboard" onclick={() => showPanel('scores')}>
				{label}
				<svg width="12" height="8" viewBox="0 0 12 8" aria-hidden="true"><path d="M2 2l4 4 4-4" /></svg>
			</button>
		{:else}Room {view.code}{/if}
	</span>
	<button
		type="button"
		class="burger"
		aria-label="Menu"
		aria-expanded={open}
		bind:this={button}
		onclick={toggle}
	>
		<svg width="26" height="26" viewBox="0 0 18 18" aria-hidden="true">
			<path d={open ? 'M3 3l12 12M15 3L3 15' : 'M2 4h14M2 9h14M2 14h14'} />
		</svg>
	</button>
</nav>

{#if open}
	<div class="sheet" bind:this={sheet} tabindex="-1" role="dialog" aria-label="Menu">
		{#if !panel}
			<div class="who">{isHost ? "You're the host" : `You're playing as ${me?.name}`}</div>
			{#if scored}{@render item('Scoreboard', () => show('scores'))}{/if}
			{@render item('Invite friends', () => show('invite'))}
			{@render item('Players', () => show('players'))}
			{@render item('How to play', () => show('how'))}
			{@render item('Change my name', go(onedit))}
			{#if isHost}{@render item('Settings', go(onsettings))}{/if}
			{@render item(TITLES.sound, () => show('sound'))}
			{#if isHost}{@render item(TITLES.tv, () => show('tv'))}{/if}
			{#if !isHost}{@render item(TITLES.more, () => show('more'))}{/if}
			<hr />
			{@render item('Leave game', () => show('leave'), true)}
			{#if isHost}
				<div class="who">Host only</div>
				{@render item(TITLES.more, () => show('more'))}
				{#if view.hasAwards && ['lobby', 'over', 'result'].includes(view.phase)}
					{@render item('End-of-night awards', go(awards))}
				{/if}
				{#if inRound}{@render item(TITLES.skip, () => show('skip'))}{/if}
				{#if playing}{@render item('End game', () => show('end'), true)}{/if}
				{@render item('Close room', () => show('close'), true)}
			{/if}
		{:else}
			<button type="button" class="menu-back" onclick={() => show(panel === 'move' ? 'more' : null)}>
				{panel !== 'move' ? 'Back to menu' : isHost ? 'Back to change game' : 'Back to more games'}
			</button>
			<h2>{TITLES[panel]}</h2>
			{#if panel === 'scores'}
				<p>
					{wolf
						? toWin
							? `First to ${toWin} points wins. People level at the top share it.`
							: 'Points add up until the host ends the game.'
						: `First to ${(view.settings as SheepleSettings).goal} wool wins.`}
				</p>
				{#each scores as p (p.id)}
					<div class="player score">
						<Face name={p.name} colour={p.colour} size={26} />
						<span>
							{named(view, () => p.name)(p.id)}
							{#if view.sheeple && p.id === sheepNow(view.sheeple)}<small>Black Sheep</small>{/if}
						</span>
						<b>{p.score} {wolf ? (p.score === 1 ? 'point' : 'points') : 'wool'}</b>
					</div>
				{/each}
			{:else if panel === 'invite'}
				<p>Scan this with a phone camera, or share the room code.</p>
				<div class="qr"><Qr code={view.code} /></div>
				<div class="code">{view.code}</div>
			{:else if panel === 'how'}
				{#each RULES[view.game] as rule (rule)}<p>{rule}</p>{/each}
			{:else if panel === 'sound'}
				<p>For your turn, and when time is nearly up. This only changes your own device.</p>
				<label class="check">
					<input type="checkbox" checked={prefs.sound} onchange={(e) => flip('sound', e.currentTarget.checked)} />Sound
				</label>
				<label class="check">
					<input type="checkbox" checked={prefs.buzz} onchange={(e) => flip('buzz', e.currentTarget.checked)} />Vibration
				</label>
				<p class="small">Vibration doesn't work on iPhones.</p>
				<p><b>Try them</b></p>
				<div class="stack tries">
					{#each TRY as [cue, name] (cue)}
						<button type="button" class="chip" disabled={!prefs.sound && !prefs.buzz} onclick={() => play(cue)}>
							{name}
						</button>
					{/each}
				</div>
			{:else if panel === 'tv'}
				<p>
					Open this on a TV or laptop everyone can see. It never shows the secret word before the end
					of a round, or anyone's hidden answer.
				</p>
				<p class="address">{location.host}/tv/{view.code}</p>
				<div class="stack">
					<a class="chip" href="/tv/{view.code}" target="_blank">Open the TV view</a>
				</div>
			{:else if panel === 'more'}
				<div class="stack">
					<button type="button" class="game" onclick={() => show('move')}>
						<Logo game={other} width={56} />
						<span><strong>{GAMES[other].name}</strong>{GAMES[other].about}</span>
					</button>
				</div>
			{:else if panel === 'move'}
				<p>{moveText}</p>
				<div class="stack">
					{#if isHost}
						<button type="button" class="chip go" onclick={bring}>Bring everyone</button>
					{/if}
					<button type="button" class="chip" onclick={() => onleave('leave', other)}>
						{isHost ? 'Go on my own' : `Leave and play ${GAMES[other].name}`}
					</button>
					<button type="button" class="chip bare" onclick={close}>Stay here</button>
					{#if isHost && view.players.length > 1}
						<p class="small">If you go on your own, someone else takes over as host here.</p>
					{/if}
				</div>
			{:else if panel === 'players'}
				<p>
					{isHost
						? 'Anyone you remove needs the code to come back.'
						: 'Only the host can remove someone.'}
				</p>
				{#each view.players as p (p.id)}
					<div class="player">
						<span>
							{p.name}
							<small>
								{p.id === view.hostId ? 'Host' : !p.connected && p.id !== view.you ? 'Reconnecting...' : ''}
							</small>
						</span>
						{#if isHost && p.id !== view.you}
							{#if asking === p.id}
								<button type="button" class="chip" onclick={() => (asking = '')}>Keep</button>
								<button type="button" class="chip solid" onclick={() => manage('remove', p.id)}>
									Yes, remove
								</button>
							{:else}
								<button
									type="button"
									class="chip"
									aria-label="Make {p.name} the host"
									onclick={() => manage('makeHost', p.id)}>Make host</button
								>
								<button
									type="button"
									class="chip red"
									aria-label="Remove {p.name}"
									onclick={() => (asking = p.id)}>Remove</button
								>
							{/if}
						{/if}
					</div>
				{/each}
			{:else}
				<p>{WARNINGS[panel]}</p>
				<div class="pair">
					<button type="button" class="chip" onclick={() => show(null)}>Cancel</button>
					<button
						type="button"
						class="chip solid"
						onclick={confirm}>{TITLES[panel]}</button
					>
				</div>
			{/if}
		{/if}
	</div>
	<button type="button" class="shade" aria-label="Close menu" onclick={close}></button>
{/if}

<style>
	nav {
		position: relative;
		z-index: 21;
		min-height: 56px;
		padding: 6px max(12px, env(safe-area-inset-right)) 6px max(14px, env(safe-area-inset-left));
		display: flex;
		align-items: center;
		gap: 10px;
		background: var(--bar);
	}
	.brand {
		display: flex;
		align-items: center;
		gap: 10px;
		font: 700 26px var(--title);
	}
	.wide {
		display: none;
	}
	.label {
		flex: 1;
		font-size: 14px;
		font-weight: 800;
	}
	.wool {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		padding: 0;
		border: 0;
		background: transparent;
		text-align: left;
		font: inherit;
	}
	.wool svg {
		flex-shrink: 0;
		margin-left: 6px;
		fill: none;
		stroke: currentColor;
		stroke-width: 2.2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.burger {
		width: 44px;
		height: 44px;
		padding: 0;
		border: 0;
		border-radius: 12px;
		display: flex;
		align-items: center;
		justify-content: center;
		background: transparent;
	}
	.burger[aria-expanded='true'] {
		background: var(--ink);
		color: var(--bar);
	}
	.burger svg {
		fill: none;
		stroke: currentColor;
		stroke-width: 2.2;
		stroke-linecap: round;
	}
	/* The menu is light in both games. */
	.sheet {
		position: absolute;
		z-index: 22;
		top: 64px;
		left: 12px;
		right: 12px;
		max-height: calc(100dvh - 80px);
		overflow-y: auto;
		padding: 10px;
		border-radius: 18px;
		background: #ffffff;
		color: #232a22;
		color-scheme: light;
		--ring: #232a22;
		box-shadow: 0 14px 34px rgb(35 42 34 / 0.3);
		font-size: 15px;
	}
	.sheet:focus {
		outline: none;
	}
	.who {
		padding: 6px 12px 8px;
		font-size: 13px;
		font-weight: 800;
		color: #4f5b4a;
	}
	.item {
		width: 100%;
		min-height: 48px;
		padding: 0 12px;
		border: 0;
		border-radius: 12px;
		background: transparent;
		text-align: left;
		font: 800 16px var(--text);
	}
	.item:hover {
		background: #eef6e6;
	}
	.item:focus-visible {
		outline-offset: -3px;
	}
	.item.danger,
	.chip.red {
		color: #a32a1f;
	}
	hr {
		margin: 6px 0;
		border: 0;
		border-top: 2px solid #d8e5cf;
	}
	.menu-back {
		min-height: 44px;
		padding: 0 12px;
		border: 0;
		background: transparent;
		color: #2f6b3a;
		font: 800 15px var(--text);
	}
	h2 {
		padding: 0 12px 6px;
		font-size: 22px;
	}
	.sheet p {
		padding: 4px 12px 8px;
	}
	.code {
		margin: 4px 12px 12px;
		padding: 10px 10px 10px 16px;
		border-radius: 14px;
		background: #232a22;
		color: #ffc93c;
		text-align: center;
		font: 700 40px var(--title);
		letter-spacing: 6px;
	}
	.qr {
		width: min(260px, 48dvh);
		margin: 0 auto;
	}
	.player {
		margin: 0 12px;
		min-height: 60px;
		border-top: 2px solid #d8e5cf;
		display: flex;
		align-items: center;
		gap: 6px;
		font-weight: 800;
	}
	.player > span {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
		line-height: 1.25;
	}
	.player.score {
		min-height: 48px;
	}
	small {
		display: block;
		font-size: 13px;
		color: #4f5b4a;
	}
	.chip {
		min-height: 44px;
		padding: 0 12px;
		border-radius: 999px;
		border: 2px solid currentColor;
		background: #ffffff;
		font: 800 13px var(--text);
	}
	.chip.solid {
		border-color: #a32a1f;
		background: #a32a1f;
		color: #ffffff;
	}
	.stack {
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 4px 12px 12px;
	}
	.stack .chip {
		min-height: 48px;
		display: flex;
		align-items: center;
		justify-content: center;
		color: #232a22;
		text-decoration: none;
		font-size: 15px;
	}
	.stack.tries {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
	}
	.tries .chip:disabled {
		opacity: 0.5;
		cursor: default;
	}
	.stack .go {
		border-color: #2f6b3a;
		background: #2f6b3a;
		color: #ffffff;
	}
	.stack .bare {
		border-color: transparent;
	}
	.stack .small {
		padding: 0;
	}
	.sheet .small {
		font-size: 14px;
		color: #4f5b4a;
	}
	.game {
		width: 100%;
		min-height: 76px;
		padding: 10px 14px;
		border: 2px solid #232a22;
		border-radius: 14px;
		background: #ffffff;
		display: flex;
		align-items: center;
		gap: 12px;
		text-align: left;
		font: 700 14px/1.3 var(--text);
	}
	.game strong {
		display: block;
		font: 700 18px var(--title);
	}
	.check {
		min-height: 48px;
		padding: 0 12px;
		display: flex;
		align-items: center;
		gap: 12px;
		font-weight: 800;
	}
	.check input {
		width: 24px;
		height: 24px;
		accent-color: #2f6b3a;
	}
	.address {
		overflow-wrap: anywhere;
		font: 700 20px var(--title);
	}
	.pair {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 8px;
		padding: 4px 12px 12px;
	}
	.pair .chip {
		font-size: 15px;
	}
	.shade {
		position: fixed;
		inset: 0;
		z-index: 20;
		width: 100%;
		border: 0;
		padding: 0;
		background: rgb(35 42 34 / 0.45);
	}
	@media (min-width: 760px) {
		nav {
			min-height: 64px;
			padding: 8px 32px;
			gap: 16px;
		}
		.wide {
			display: inline;
		}
		.label {
			text-align: right;
			font-size: 15px;
		}
		.sheet {
			top: 72px;
			left: auto;
			right: 32px;
			width: 400px;
		}
	}
</style>
