<script lang="ts">
	import { ANSWER_MAX } from '#lib/game/names.ts';
	import Logo from '../Logo.svelte';
	import Timer from '../sheeple/Timer.svelte';
	import Chat from '../Chat.svelte';
	import ClueList from './ClueList.svelte';
	import { people, peopleIn, type WolfProps } from './props.ts';

	let { view, game, link, act, who, draft }: WolfProps = $props();
	const guessing = $derived(game.guessing!);
	const caught = $derived(guessing.caught);
	const guesser = $derived(caught.includes(view.you ?? '') && guessing.mine === null);
	const left = $derived(caught.filter((id) => !guessing.done.includes(id)));
	let text = $state('');
	let busy = $state(false);
	let timeUp = $state(false);

	async function send() {
		if (busy || !guesser || !text.trim()) return;
		busy = true;
		await act('guess', { text });
		busy = false;
	}
	function zero() {
		timeUp = true;
		void send();
	}
</script>

{#snippet clock()}
	{#if view.phaseEndsAt !== null}
		<Timer endsAt={view.phaseEndsAt} skew={link.skew} onzero={zero} ring={guesser} />
	{/if}
{/snippet}

{#if guesser}
	<div class="a">
		<div class="row">
			<div>
				<h1>You've been caught!</h1>
				<p class="help soft">You get one guess. If it isn't exactly right, the others vote on whether it's close enough. If it counts, you win 1 point. If not, every sheep wins 1 more.</p>
			</div>
			{@render clock()}
		</div>
		<div class="card clues">
			<h2>The clues</h2>
			<ClueList {view} {game} {who} />
		</div>
	</div>
	<div class="b">
		<form
			class="dock"
			onsubmit={(e) => {
				e.preventDefault();
				void send();
			}}
		>
			<label for="guess">What's the word?</label>
			<input
				id="guess"
				type="text"
				bind:value={text}
				maxlength={ANSWER_MAX}
				autocomplete="off"
				enterkeyhint="done"
				disabled={timeUp}
			/>
			<button class="btn" disabled={busy || timeUp || !text.trim()}>
				{timeUp ? "Time's up" : 'Lock in guess'}
			</button>
		</form>
	</div>
{:else}
	<div class="a">
		<div class="watch">
			<Logo game="wolf" width={100} />
			<h1>The room caught {peopleIn(caught, who)}</h1>
			<p class="help soft">
				{guessing.mine !== null
					? `You guessed "${guessing.mine}".`
					: caught.length > 1
						? 'They each get one guess at the word.'
						: 'They get one guess at the word.'}
			</p>
			{@render clock()}
			{#if caught.length > 1 && left.length}
				<p role="status">Waiting for {peopleIn(left, who)}.</p>
			{/if}
		</div>
		<Chat
			{view}
			chat={game.chat}
			{act}
			{who}
			{draft}
			note={left.length ? `${people(left, who)} can't see this until ${left.length > 1 ? 'they have all' : "they've"} guessed.` : ''}
		/>
	</div>
	<div class="b">
		<div class="card">
			<h2>The clues</h2>
			<ClueList {view} {game} {who} note={(id) => (caught.includes(id) ? 'Caught' : '')} />
		</div>
	</div>
{/if}

<style>
	.row {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
		gap: 12px;
	}
	.watch {
		padding: 8px 0;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 12px;
		text-align: center;
	}
	h2 {
		margin-bottom: 6px;
		font-size: 20px;
	}
	label {
		font-size: 15px;
		font-weight: 800;
	}
</style>
