<script lang="ts">
	import { untrack } from 'svelte';
	import type { RoomLink } from '#lib/client/room.svelte.ts';
	import { ANSWER_MAX } from '#lib/game/names.ts';
	import Face from '../Face.svelte';
	import Skip from '../Skip.svelte';
	import { named } from '../named.ts';
	import Waiting from '../Waiting.svelte';
	import type { RoundProps } from './props.ts';
	import Timer from './Timer.svelte';

	let { view, link, game, isHost, act, who }: RoundProps & { link: RoomLink } = $props();

	const answering = $derived(game.answering!);
	const mine = $derived(answering.mine);
	const locked = $derived(!!mine?.locked);
	const people = $derived(view.players.filter((p) => game.playing.includes(p.id)));
	const missing = $derived(people.filter((p) => !answering.locked.includes(p.id)));
	let text = $state(untrack(() => mine?.text ?? ''));
	let busy = $state(false);
	let timeUp = $state(false);

	async function send(lock: boolean) {
		if (busy || !text.trim()) return;
		busy = true;
		await act('answer', { text, locked: lock });
		busy = false;
	}
	function zero() {
		timeUp = true;
		// Whatever is typed counts. The server waits a moment for this.
		if (!locked && text.trim()) void act('answer', { text });
	}
	const note = (p: (typeof people)[number]) =>
		answering.locked.includes(p.id)
			? 'Locked in'
			: !p.connected && p.id !== view.you
				? 'Reconnecting...'
				: 'Thinking...';
</script>

<main class="play">
	<div class="a">
		<div class="question">
			<div>
				{game.tiebreak
					? 'Tiebreaker'
					: game.shepherd === view.you
						? "You're the shepherd this round. Read it out!"
						: `${who(game.shepherd)} is the shepherd this round`}
			</div>
			<h1>{game.question}</h1>
		</div>
		<div class="row">
			<label for="answer">
				{locked ? 'Hidden until everyone locks in' : 'Your answer (hidden until everyone locks in)'}
			</label>
			{#if view.phaseEndsAt !== null}
				<Timer endsAt={view.phaseEndsAt} skew={link.skew} onzero={zero} ring={!locked} />
			{/if}
		</div>
		{#if locked}
			<div class="card mine">
				<div class="soft">You locked in</div>
				<strong>{mine!.text}</strong>
				{#if !timeUp}
					<button type="button" disabled={busy} onclick={() => send(false)}>Change my answer</button>
				{/if}
			</div>
		{:else}
			<form
				onsubmit={(e) => {
					e.preventDefault();
					void send(true);
				}}
			>
				<input
					id="answer"
					type="text"
					bind:value={text}
					maxlength={ANSWER_MAX}
					placeholder="What will the others say?"
					autocomplete="off"
					enterkeyhint="done"
					disabled={timeUp}
				/>
				<button class="btn lock" disabled={busy || timeUp || !text.trim()}>
					{timeUp ? "Time's up" : 'Lock it in'}
				</button>
			</form>
			{#if answering.baas && !timeUp}
				{#key answering.baas}
					<div class="baa" role="status">Baa! The flock is waiting for you.</div>
				{/key}
			{/if}
		{/if}
		{#if isHost}<Skip what="question" onskip={() => act('skip')} />{/if}
	</div>
	<div class="b">
		<h2 role="status">
			{missing.length
				? `${people.length - missing.length} of ${people.length} locked in`
				: "Everyone's in!"}
		</h2>
		<ul class={{ crowded: people.length > 8 }}>
			{#each people as p (p.id)}
				<li>
					<Face name={p.name} colour={p.colour} size={26} />
					<span>{named(view, who)(p.id)}<small>{note(p)}</small></span>
				</li>
			{/each}
		</ul>
		<Waiting {view} {act} ids={missing.map((p) => p.id)} all={locked} />
		{#if locked && missing.length}
			<div class="dock">
				<button type="button" class="btn plain small" onclick={() => act('baa')}>
					{answering.baas ? `Baa! x${answering.baas}` : 'Baa! at the slow ones'}
				</button>
				{#if isHost}
					<button type="button" class="btn" onclick={() => act('goOn')}>
						Go on without {missing.length === 1 ? who(missing[0].id) : `${missing.length} players`}
					</button>
				{/if}
			</div>
		{/if}
	</div>
</main>

<style>
	.question {
		padding: 24px 20px;
		border-radius: 24px;
		background: var(--main);
		color: var(--main-ink);
		text-align: center;
	}
	.question div {
		color: #ffc93c;
		font-size: 14px;
		font-weight: 800;
	}
	h1 {
		margin-top: 10px;
		font-size: 30px;
		line-height: 1.2;
	}
	.row {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 12px;
		min-height: 40px;
	}
	label {
		font-size: 15px;
		font-weight: 800;
	}
	form {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	input {
		width: 100%;
		height: 56px;
		padding: 0 16px;
		border: 2px solid var(--ink);
		border-radius: 14px;
		background: var(--card);
		font: 700 18px var(--text);
	}
	.lock {
		background: #ffc93c;
		color: #232a22;
	}
	.mine {
		text-align: center;
		font-size: 14px;
		font-weight: 800;
	}
	.mine strong {
		display: block;
		font: 700 28px/1.25 var(--title);
		overflow-wrap: anywhere;
	}
	.mine button {
		margin-top: 6px;
		min-height: 44px;
		padding: 0 14px;
		border: 0;
		background: transparent;
		color: var(--link);
		font: 800 15px var(--text);
	}
	.baa {
		padding: 12px 16px;
		border-radius: 16px;
		background: #ffc93c;
		text-align: center;
		font-weight: 800;
	}
	h2 {
		font-size: 20px;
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
		gap: 10px;
		min-width: 0;
		padding: 8px 10px;
		border-radius: 14px;
		background: var(--card);
		font-size: 15px;
		font-weight: 800;
		line-height: 1.25;
	}
	li span {
		min-width: 0;
		overflow-wrap: anywhere;
	}
	small {
		display: block;
		font-size: 12px;
		color: var(--soft);
	}
	@media (max-width: 759px) {
		.crowded {
			grid-template-columns: repeat(3, minmax(0, 1fr));
			gap: 6px;
		}
		.crowded li {
			gap: 6px;
			padding: 6px;
			font-size: 13px;
		}
	}
	@media (min-width: 760px) {
		.question {
			padding: 56px 40px;
		}
		h1 {
			font-size: 42px;
		}
	}
	@media (prefers-reduced-motion: no-preference) {
		.baa {
			animation: wiggle 0.5s;
		}
	}
	@keyframes wiggle {
		25% {
			transform: rotate(-2deg);
		}
		50% {
			transform: rotate(2deg) scale(1.03);
		}
		75% {
			transform: rotate(-1deg);
		}
	}
</style>
