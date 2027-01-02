<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { goto, refreshAll } from '$app/navigation';
	import { call } from '#lib/client/api.ts';
	import {
		forgetSeat,
		hostChangeSeen,
		lastPlayer,
		lastSeat,
		rememberSeat,
		sawHostChange
	} from '#lib/client/device.ts';
	import { cueFor, play, soundsFor, wakeSound } from '#lib/client/cue.ts';
	import { stayLit } from '#lib/client/lit.ts';
	import { RoomLink } from '#lib/client/room.svelte.ts';
	import { GAMES, type GameId } from '#lib/game/settings.ts';
	import type { RoomView } from '#lib/game/types.ts';
	import Awards from './Awards.svelte';
	import EditPlayer from './EditPlayer.svelte';
	import Floats from './Floats.svelte';
	import HowTo from './HowTo.svelte';
	import Lobby from './Lobby.svelte';
	import Menu from './Menu.svelte';
	import Message from './Message.svelte';
	import NoRoom from './NoRoom.svelte';
	import Reactions from './Reactions.svelte';
	import Settings from './Settings.svelte';
	import Round from './sheeple/Round.svelte';
	import WolfRound from './wolf/Round.svelte';

	let {
		data
	}: { data: { code: string; game: GameId | null; view: RoomView | null; cameBack: boolean } } =
		$props();

	// The page is rebuilt when the room or seat changes, so reading these once is right.
	const { code, view: first } = untrack(() => data);
	let link = $state.raw<RoomLink | null>(first ? new RoomLink(code, first.you!, first) : null);
	let missing = $state(false);
	let error = $state('');
	let screen = $state<'room' | 'settings' | 'edit' | 'how'>('room');
	let choosing = $state(false);
	let hostSeen = $state(Infinity);

	const view = $derived(link?.view ?? null);
	const gone = $derived(link?.gone ?? null);
	const game = $derived(view?.game ?? gone?.game ?? data.game);
	const isHost = $derived(!!view && view.you === view.hostId);
	const newHost = $derived(
		isHost && view!.hostChange?.to === view!.you && view!.hostChange!.n > hostSeen
			? view!.hostChange
			: null
	);

	onMount(() => {
		hostSeen = hostChangeSeen(code);
		void begin();
		return () => stop();
	});
	let stop = () => {};

	async function begin() {
		if (first) rememberSeat(code, first.you!);
		else if (data.cameBack) {
			// They left earlier: take the same seat again.
			const reply = await call(`/api/rooms/${code}/join`, {});
			if (reply.ok) await refreshAll();
			else error = reply.error;
			return;
		} else {
			// If this tab had a seat, the stream explains what happened to it.
			const seat = lastSeat(code);
			if (seat) link = new RoomLink(code, seat, null);
			else if (data.game) return void goto(`/join/${code}`, { replace: true });
			else return void (missing = true);
		}
		stop = link!.start();
	}

	async function takeBack() {
		const reply = await call<{ taken?: string }>(`/api/rooms/${code}/join`, {
			name: gone!.name,
			colour: lastPlayer().colour,
			confirmed: true
		});
		if (!reply.ok) return void (error = reply.error);
		error = '';
		link!.gone = null;
		link!.open();
	}

	async function leave(type: 'leave' | 'close', to = game) {
		const reply = await link!.act(type);
		if (!reply.ok) return void say(reply.error);
		forgetSeat(code);
		await goto(`/${to}`);
	}

	function gotHost() {
		hostSeen = view!.hostChange!.n;
		sawHostChange(code, hostSeen);
		choosing = false;
	}
	async function passOn(player: string) {
		const reply = await link!.act('makeHost', { player });
		if (reply.ok) gotHost();
		else say(reply.error);
	}

	// Short messages along the bottom.
	let toast = $state('');
	let toastTimer: ReturnType<typeof setTimeout> | undefined;
	function say(text: string) {
		toast = text;
		clearTimeout(toastTimer);
		toastTimer = setTimeout(() => (toast = ''), 5000);
	}
	let told = untrack(() => first?.notices.at(-1)?.n ?? 0);
	$effect(() => {
		const fresh = view?.notices.filter((n) => n.n > told) ?? [];
		if (!fresh.length) return;
		told = fresh.at(-1)!.n;
		const text = fresh.map((n) => n.text).join('. ');
		untrack(() => say(text));
	});
	// A new question brings everyone back from settings, the name form and the guide.
	let phase = untrack(() => first?.phaseId);
	$effect(() => {
		if (!view || view.phaseId === phase) return;
		phase = view.phaseId;
		if (['answer', 'live', 'word', 'spoken', 'awards'].includes(view.phase)) screen = 'room';
	});
	// Settings can be open during a round, so give way when the game needs the host.
	const needed = $derived(
		!!view?.wolf &&
			(view.wolf.speaker === view.you ||
				view.phase === 'vote' ||
				view.phase === 'check' ||
				(view.phase === 'guess' && view.wolf.card?.role === 'wolf'))
	);
	$effect(() => {
		if (needed && untrack(() => screen) === 'settings') screen = 'room';
	});
	// Moving to the other game does too.
	$effect(() => {
		void game;
		screen = 'room';
	});
	let heard = untrack(() => first);
	$effect(() => {
		if (!view) return;
		soundsFor(view.game);
		const cue = cueFor(heard, view);
		heard = view;
		if (cue) play(cue);
	});
	let menu = $state<ReturnType<typeof Menu>>();
	const onmore = () => menu?.showPanel('more');
	// Keep the screen on during a game, where the browser allows it.
	const playing = $derived(!!view && view.phase !== 'lobby' && !gone);
	$effect(() => {
		if (playing) return stayLit();
	});
	// Someone who stops being host loses the settings screen.
	$effect(() => {
		if (!isHost && screen === 'settings') screen = 'room';
	});
</script>

<svelte:window onpointerdown={wakeSound} />

<svelte:head><title>{game ? `${GAMES[game].name} · ${code}` : 'Party Games'}</title></svelte:head>

{#if missing}
	<NoRoom />
{:else}
	<div class="theme {game ?? 'home'}">
		{#if gone}
			{#if gone.reason === 'moved'}
				<Message
					{game}
					title="You're playing on another device"
					text="Your seat and score went with you."
					news={error || 'If that was you, carry on over there.'}
				>
					<button class="btn" onclick={takeBack}>Play on this one instead</button>
					<a class="btn plain" href="/">Back to the start</a>
				</Message>
			{:else if gone.reason === 'removed'}
				<Message
					{game}
					title="You're out of the room"
					text="The host removed you from this game."
					news="If that was a mistake, you can join again with the code."
				>
					<a class="btn" href="/" onclick={() => forgetSeat(code)}>Back to the start</a>
					<a class="btn plain" href="/join/{code}">Join again</a>
				</Message>
			{:else if gone.reason === 'left'}
				<Message {game} title="You've left the room" text="Your seat and score are saved.">
					<button class="btn" onclick={() => location.reload()}>Go back in</button>
					<a class="btn plain" href="/">Back to the start</a>
				</Message>
			{:else}
				<Message {game} title="This room has closed" text="Thanks for playing!">
					<a class="btn" href="/" onclick={() => forgetSeat(code)}>Back to the start</a>
				</Message>
			{/if}
		{:else if error}
			<Message {game} title="You can't get back in yet" text={error}>
				<button class="btn" onclick={() => location.reload()}>Try again</button>
				<a class="btn plain" href="/">Back to the start</a>
			</Message>
		{:else if link?.idle}
			<Message {game} title="Still playing?" text="Nothing has happened here for a while.">
				<button class="btn" onclick={() => link!.carryOn()}>Tap to carry on</button>
			</Message>
		{:else if link?.lost}
			<Message
				{game}
				title="You've lost connection"
				text="Your place and your points are saved."
				news="Trying to reconnect..."
			>
				<button class="btn" onclick={link.open}>Try now</button>
				<a class="btn plain" href="/{game ?? ''}">Go to the start</a>
			</Message>
		{:else if view && link}
			<Menu
				bind:this={menu}
				{view}
				{link}
				{isHost}
				{say}
				onsettings={() => (screen = 'settings')}
				onedit={() => (screen = 'edit')}
				onleave={leave}
			/>
			{#if view.reactions && screen === 'room' && !newHost}<Reactions {link} />{/if}
			<Floats {view} />
			{#if newHost}
				<Message
					{game}
					title="You're the host now"
					text={newHost.why === 'given'
						? 'The last host passed it on to you.'
						: `The host ${newHost.why === 'left' ? 'left' : 'lost connection'}, so the game picked the player who joined first.`}
					news={game === 'wolf'
						? 'You start each round and move it along.'
						: view.settings.mode === 'live'
							? 'You give out the wool and start each question.'
							: 'You start each round, match answers and close the votes.'}
				>
					{#if choosing}
						<div class="choices">
							{#each view.players.filter((p) => p.id !== view.you) as p (p.id)}
								<button class="btn plain" onclick={() => passOn(p.id)}>{p.name}</button>
							{/each}
						</div>
					{/if}
					<button class="btn" onclick={gotHost}>Got it</button>
					{#if !choosing && view.players.length > 1}
						<button class="btn plain" onclick={() => (choosing = true)}>
							Pass it to someone else
						</button>
					{/if}
				</Message>
			{:else if screen === 'settings' && isHost}
				<Settings {view} {link} ondone={() => (screen = 'room')} />
			{:else if screen === 'edit'}
				<EditPlayer {view} {link} ondone={() => (screen = 'room')} />
			{:else if view.awards}
				<Awards {view} {link} {isHost} {say} />
			{:else if view.sheeple}
				<Round {view} {link} {isHost} {say} {onmore} />
			{:else if view.wolf}
				<WolfRound {view} {link} {isHost} {say} {onmore} />
			{:else if screen === 'how'}
				<HowTo {view} ondone={() => (screen = 'room')} />
			{:else}
				<Lobby
					{view}
					{link}
					{isHost}
					{say}
					onsettings={() => (screen = 'settings')}
					onedit={() => (screen = 'edit')}
					onhow={() => (screen = 'how')}
					oninvite={() => menu?.showPanel('invite')}
				/>
			{/if}
		{:else}
			<main class="page"><p role="status">Finding your seat...</p></main>
		{/if}
		<div class="toast" role="status">{#if toast}<span>{toast}</span>{/if}</div>
	</div>
{/if}

<style>
	.choices {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 8px;
	}
	.choices .btn {
		padding: 8px 12px;
		font-size: 17px;
	}
	.toast {
		position: fixed;
		z-index: 30;
		left: 16px;
		right: 16px;
		bottom: calc(92px + env(safe-area-inset-bottom));
		display: flex;
		justify-content: center;
		pointer-events: none;
	}
	.toast span {
		max-width: 480px;
		padding: 12px 20px;
		border-radius: 18px;
		background: #232a22;
		color: #ffffff;
		border: 2px solid #ffffff;
		font-size: 15px;
		font-weight: 800;
	}
</style>
