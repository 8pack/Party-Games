<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { call } from '#lib/client/api.ts';
	import { lastPlayer, rememberPlayer } from '#lib/client/device.ts';
	import { cleanName, freeColour } from '#lib/game/names.ts';
	import { GAMES, type GameId } from '#lib/game/settings.ts';
	import CodeInput from './CodeInput.svelte';
	import PlayerFields from './PlayerFields.svelte';

	let {
		game,
		kind,
		fixedCode = '',
		colours = [],
		onback
	}: { game: GameId; kind: 'create' | 'join'; fixedCode?: string; colours?: number[]; onback?: () => void } = $props();

	type Found = { code: string; game: GameId; players: number; colours: number[]; seated: boolean };
	let typed = $state('');
	let found = $state<Found | null>(null);
	let codeError = $state('');
	let name = $state('');
	let colour = $state(0);
	/** Colours other people in the room have. */
	let used = $state.raw(untrack(() => colours));
	/** True once they choose a colour themselves. Until then, any free one will do. */
	let chose = false;
	let error = $state('');
	let taken = $state('');
	let busy = $state(false);

	const code = $derived(fixedCode || typed);
	const wrongGame = $derived(!!found && found.game !== game);
	const ready = $derived(
		!!cleanName(name) && (kind === 'create' || !!fixedCode || (!!found && !wrongGame))
	);

	onMount(() => {
		const last = lastPlayer();
		name ||= last.name; // keep anything typed while the page loaded
		colour = freeColour(used, last.colour);
	});
	function nowUsed(list: number[]) {
		used = list;
		if (list.includes(colour)) chose = false;
		colour = freeColour(list, colour);
	}

	async function look() {
		const asked = typed;
		found = null;
		used = [];
		codeError = '';
		if (asked.length !== 4) return;
		const reply = await call<Found>(`/api/rooms/${asked}`);
		if (asked !== typed) return; // they kept typing
		if (!reply.ok) codeError = reply.error;
		else if (reply.data.seated) await goto(`/room/${asked}`);
		else {
			found = reply.data;
			nowUsed(found.game === game ? found.colours : []);
			if (found.game !== game) codeError = `That code is for a ${GAMES[found.game].name} room.`;
		}
	}

	async function send(confirmed: boolean) {
		if (!ready || busy) return;
		busy = true;
		error = '';
		const who = { name, colour, anyColour: !chose };
		const reply =
			kind === 'create'
				? await call<{ code?: string; taken?: string }>('/api/rooms', { game, ...who })
				: await call<{ code?: string; taken?: string }>(`/api/rooms/${code}/join`, {
						...who,
						confirmed
					});
		if (!reply.ok) {
			error = reply.error;
			taken = '';
			if (kind === 'join') {
				// Perhaps someone just took this colour.
				const room = await call<Found>(`/api/rooms/${code}`);
				if (room.ok) nowUsed(room.data.colours);
			}
		} else if (reply.data.taken) taken = reply.data.taken;
		else {
			rememberPlayer(cleanName(name)!, colour);
			await goto(`/room/${reply.data.code ?? code}`, { replace: !!fixedCode });
		}
		busy = false;
	}

	function submit(event: SubmitEvent) {
		event.preventDefault();
		void send(false);
	}
</script>

{#if taken}
	<main class="page">
		<h1 class="big">Is that you?</h1>
		<p>{taken} is already in this room.</p>
		<p class="card">
			If it's you, your seat and score move to this device, and the other one stops playing.
		</p>
		<div class="push actions">
			<button class="btn" disabled={busy} onclick={() => send(true)}>Yes, that's me</button>
			<button
				class="btn plain"
				onclick={() => {
					taken = '';
					name = '';
				}}>Pick another name</button
			>
		</div>
	</main>
{:else}
	<main class="page">
		{#if onback}<button type="button" class="back" onclick={onback}>Back</button>
		{:else}<a class="back" href="/{game}">Back</a>{/if}
		<div>
			<h1 class="big">
				{kind === 'create' ? 'Create a room' : fixedCode ? `Join room ${fixedCode}` : 'Join a room'}
			</h1>
			<p class="soft">
				{#if kind === 'create'}You'll be the host of {GAMES[game].name}.
				{:else if fixedCode}{GAMES[game].name}: {GAMES[game].about}
				{:else}The host has the code on their screen.{/if}
			</p>
		</div>
		<form onsubmit={submit}>
			{#if kind === 'join' && !fixedCode}
				<CodeInput
					bind:code={typed}
					error={codeError}
					help={found && !wrongGame
						? `Found it: ${found.players} ${found.players === 1 ? 'player' : 'players'} in the room.`
						: ''}
					oninput={look}
				>
					{#if found && wrongGame}
						<a class="btn plain small" href="/join/{found.code}">Go to {GAMES[found.game].name}</a>
					{/if}
				</CodeInput>
			{/if}
			<PlayerFields bind:name bind:colour {used} {error} onpick={() => (chose = true)} />
			<button class="btn push" disabled={!ready || busy}>
				{kind === 'create' ? 'Create room' : 'Join room'}
			</button>
		</form>
	</main>
{/if}

<style>
	form {
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	.actions {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	@media (min-width: 760px) {
		form {
			flex: none;
			gap: 20px;
		}
	}
</style>
