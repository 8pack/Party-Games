<script lang="ts">
	import type { RoomLink } from '#lib/client/room.svelte.ts';
	import type { RoomView } from '#lib/game/types.ts';
	import Message from '../Message.svelte';
	import Answer from './Answer.svelte';
	import Live from './Live.svelte';
	import Match from './Match.svelte';
	import Over from './Over.svelte';
	import Results from './Results.svelte';
	import Tie from './Tie.svelte';
	import Vote from './Vote.svelte';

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
		/** Opens "More games" in the menu. */
		onmore: () => void;
	} = $props();

	const game = $derived(view.sheeple!);
	const me = $derived(view.players.find((p) => p.id === view.you));
	const waiting = $derived(
		['answer', 'match', 'vote'].includes(view.phase) && !game.playing.includes(view.you ?? '')
	);

	async function act(type: string, data: Record<string, unknown> = {}) {
		const reply = await link.act(type, data);
		if (!reply.ok) say(reply.error);
		return reply.ok;
	}
	/** A player's name, or "You". */
	const who = (id: string) =>
		id === view.you
			? 'You'
			: (view.players.find((p) => p.id === id)?.name ?? game.names[id] ?? 'Someone');

	// Each new phase starts at the top of the page.
	const phaseId = $derived(view.phaseId); // on its own, so other updates don't scroll the page
	$effect(() => {
		void phaseId;
		window.scrollTo(0, 0);
	});
</script>

{#key view.phaseId}
	{#if waiting}
		<Message
			game="sheeple"
			title={me?.score === null ? 'You made it!' : "You're back!"}
			text="A round is going on, so you'll join at the start of the next one."
			news={me?.score === null
				? "You'll start level with whoever is in last place, so you're still in it."
				: 'Your score is safe.'}
		/>
	{:else if view.phase === 'answer'}
		<Answer {view} {link} {game} {isHost} {act} {who} />
	{:else if view.phase === 'match'}
		<Match {view} {link} {game} {isHost} {act} {who} />
	{:else if view.phase === 'vote'}
		<Vote {view} {link} {game} {isHost} {act} {who} />
	{:else if view.phase === 'live'}
		<Live {view} {link} {game} {isHost} {act} {who} />
	{:else if view.phase === 'results'}
		<Results {view} {link} {game} {isHost} {act} {who} />
	{:else if view.phase === 'tie'}
		<Tie {view} {link} {game} {isHost} {act} {who} />
	{:else if view.phase === 'over'}
		<Over {view} {link} {game} {isHost} {act} {who} {onmore} />
	{/if}
{/key}
