<script lang="ts">
	import { onMount } from 'svelte';
	import { matchMode, setMatchMode } from '#lib/client/device.ts';
	import type { RoomLink } from '#lib/client/room.svelte.ts';
	import { betweenRounds } from '#lib/game/engine.ts';
	import {
		ANSWER_TIMES,
		BREAK_TIMES,
		CLUE_ROUNDS,
		GAMES,
		GOAL,
		longestRound,
		MATCH_TIMES,
		MAX_PLAYERS,
		mostWolves,
		PACKS,
		SEES,
		SEES_NAMES,
		wolvesFor,
		tapPack,
		timeText,
		WOLF_GOALS,
		WOLF_TIMES,
		type SheepleSettings,
		type WolfSettings
	} from '#lib/game/settings.ts';
	import type { RoomView } from '#lib/game/types.ts';
	import Segments from './Segments.svelte';
	import Stepper from './Stepper.svelte';

	let { view, link, ondone }: { view: RoomView; link: RoomLink; ondone: () => void } = $props();

	// Taps show at once; the server's answer then replaces them.
	let draft = $state.raw<Record<string, unknown>>({});
	let sending = 0;
	let error = $state('');
	let match = $state<'tap' | 'drag'>('drag');
	onMount(() => (match = matchMode()));

	const settings = $derived({ ...view.settings, ...view.queued, ...draft });
	const sheeple = $derived(settings as SheepleSettings);
	const wolf = $derived(settings as WolfSettings);
	const open = $derived(betweenRounds(view.phase));
	/** The mode to show settings for. A change of mode waits for the lobby. */
	const live = $derived((view.phase === 'lobby' ? settings : view.settings).mode === 'live');
	const waiting = $derived(Object.keys(view.queued ?? {}).some((key) => key !== 'mode'));
	const count = $derived(view.players.length);
	const suggested = $derived(mostWolves(count));
	const wolves = $derived(wolvesFor(wolf.wolves, count));
	const least = $derived(GAMES[view.game].least);
	const minutes = $derived(longestRound(wolf, count));

	const range = (min: number, max: number) =>
		Array.from({ length: max - min + 1 }, (_, i) => min + i);
	const players = (n: number) => `${n} ${n === 1 ? 'player' : 'players'}`;

	const set = (key: string) => async (value: unknown) => {
		draft = { ...draft, [key]: value };
		sending++;
		const reply = await link.act('settings', { changes: { [key]: value } });
		error = reply.ok ? '' : reply.error;
		if (!--sending) draft = {};
	};
</script>

<main class="page">
	<div>
		<h1>Game settings</h1>
		<p class="soft">
			{#if !open}A round is going on, so changes start with the next one.
			{:else if view.game === 'wolf' && !live}
				{minutes === null
					? 'No limit on round length while a timer is off.'
					: `With ${players(count)}, a round takes up to ${minutes} min.`}
			{:else}These apply to everyone in the room.{/if}
		</p>
	</div>
	<div>
		<Segments
			label="How you're playing"
			options={[
				{ id: 'online', name: 'Online' },
				{ id: 'live', name: 'In person' }
			]}
			value={settings.mode}
			onpick={set('mode')}
		/>
		{#if view.phase !== 'lobby' && settings.mode !== view.settings.mode}
			<p class="soft" role="status">You'll switch to {settings.mode === 'live' ? 'in person' : 'online'} once you're back in the lobby.</p>
		{/if}
	</div>
	<div class="card" role="group" aria-labelledby="pack">
		<div class="label" id="pack">Theme packs<small class="soft">What the {view.game === 'wolf' ? 'words' : 'questions'} are about. Pick more than one, and they take equal turns.</small></div>
		<div class="packs">
			{#each PACKS as p (p.id)}
				<button type="button" role="checkbox" aria-checked={settings.packs.includes(p.id)} onclick={() => set('packs')(tapPack(settings.packs, p.id))}>
					{p.name}<small>{p.about}</small>
				</button>
			{/each}
		</div>
		{#if settings.packs.includes('family') && settings.packs.length > 1}
			<small class="mixing">For children, pick Family on its own. The other packs aren't all meant for them.</small>
		{/if}
	</div>
	<Stepper
		label="Most players"
		note="{least} to {MAX_PLAYERS} people"
		value={settings.maxPlayers}
		values={range(least, MAX_PLAYERS)}
		onpick={set('maxPlayers')}
	/>
	{#if view.game === 'sheeple'}
		<Stepper
			label="Wool to win"
			note="A tie plays on until someone leads"
			value={sheeple.goal}
			values={range(GOAL.min, GOAL.max)}
			onpick={set('goal')}
		/>
		{#if !live}
			<Stepper
				label="Time to answer"
				note="Off gives everyone as long as they like"
				value={sheeple.answerTime}
				values={ANSWER_TIMES}
				text={timeText}
				onpick={set('answerTime')}
			/>
			<Stepper
				label="Time to vote"
				note="For each match. Off waits for the host"
				value={sheeple.matchTime}
				values={MATCH_TIMES}
				text={timeText}
				onpick={set('matchTime')}
			/>
			<label class="card check">
				<input
					type="checkbox"
					checked={sheeple.matchMajority}
					onchange={(e) => set('matchMajority')(e.currentTarget.checked)}
				/>
				<span class="label">
					End the vote at 75%<small class="soft">Once 75% of voters agree on every match</small>
				</span>
			</label>
			<div class="card">
				<div class="label">
					How you match answers<small class="soft">This one only changes your own screen</small>
				</div>
				<Segments
					inset
					label="How you match answers"
					options={[
						{ id: 'drag', name: 'Drag and drop' },
						{ id: 'tap', name: 'Tap and tap' }
					]}
					value={match}
					onpick={(m) => setMatchMode((match = m))}
				/>
			</div>
		{/if}
	{:else}
		{#if !live || wolf.keepScore}
			<Stepper
				label="Points to win"
				note={wolf.goal
					? 'People level at the top share the win'
					: 'Off plays on until you end the game'}
				value={wolf.goal ?? 0}
				values={WOLF_GOALS}
				text={(n) => (n ? String(n) : 'Off')}
				onpick={set('goal')}
			/>
		{/if}
		<Stepper
			label="Wolves"
			note={wolves < wolf.wolves
				? `At most 1 for every 5 players, so with ${players(count)} there will be ${wolves}`
				: `At most 1 for every 5 players. Suggested for ${players(count)}: ${suggested}`}
			value={wolf.wolves}
			values={range(1, mostWolves(settings.maxPlayers))}
			onpick={set('wolves')}
		/>
		{#if wolves !== suggested}
			<button type="button" class="btn plain small" onclick={() => set('wolves')(suggested)}>
				Use the suggested number
			</button>
		{/if}
		{#if wolf.wolves > 1}
			<label class="card check">
				<input
					type="checkbox"
					checked={wolf.wolvesKnow}
					onchange={(e) => set('wolvesKnow')(e.currentTarget.checked)}
				/>
				<span class="label">
					Wolves know each other<small class="soft">Each wolf's card names the others</small>
				</span>
			</label>
		{/if}
		<Stepper
			label="Clue rounds"
			note="Before the vote"
			value={wolf.rounds}
			values={range(CLUE_ROUNDS.min, CLUE_ROUNDS.max)}
			onpick={set('rounds')}
		/>
		{#if !live}
			<Stepper
				label="Time per clue"
				note="Or you miss your turn"
				value={wolf.clueTime}
				values={WOLF_TIMES}
				text={timeText}
				onpick={set('clueTime')}
			/>
			<Stepper
				label="Time between clue rounds"
				note="And before the talk. Off waits for the host"
				value={wolf.breakTime}
				values={BREAK_TIMES}
				text={timeText}
				onpick={set('breakTime')}
			/>
			<Stepper
				label="Time to talk"
				note="Off skips the discussion"
				value={wolf.talkTime}
				values={WOLF_TIMES}
				text={timeText}
				onpick={set('talkTime')}
			/>
			<Stepper
				label="Time to vote"
				note="Picks count at zero"
				value={wolf.voteTime}
				values={WOLF_TIMES}
				text={timeText}
				onpick={set('voteTime')}
			/>
		{/if}
		<div class="card">
			<div class="label">
				Wolf help<small class="soft">
					{{
						nothing: 'The wolf only knows that they are the wolf',
						category: 'The wolf sees what kind of thing the word is',
						hint: 'The wolf gets a word they can say as a clue',
						both: 'The wolf sees what kind of thing the word is, and a word they can say'
					}[wolf.sees]}
				</small>
			</div>
			<Segments
				inset
				label="Wolf help"
				columns={2}
				options={SEES.map((id) => ({ id, name: SEES_NAMES[id] }))}
				value={wolf.sees}
				onpick={set('sees')}
			/>
		</div>
		<label class="card check">
			<input
				type="checkbox"
				checked={wolf.redemption}
				onchange={(e) => set('redemption')(e.currentTarget.checked)}
			/>
			<span class="label">
				Wolf redemption<small class="soft">
					A caught wolf gets one guess at the word. If they're right, they win 1 point. If it isn't exact, the room votes on whether it's close enough. If they're wrong,
					every sheep wins 1 more. Off ends the round at the vote.
				</small>
			</span>
		</label>
		{#if live}
			<label class="card check">
				<input
					type="checkbox"
					checked={wolf.keepScore}
					onchange={(e) => set('keepScore')(e.currentTarget.checked)}
				/>
				<span class="label">
					Keep score<small class="soft">Worked out from the host's vote count</small>
				</span>
			</label>
		{/if}
	{/if}
	<div class="dock push">
		<div class="bad" role="status">{error}</div>
		{#if waiting}<p class="saved" role="status">Saved. Your changes start with the next round.</p>{/if}
		<button class="btn" onclick={ondone}>Done</button>
	</div>
</main>

<style>
	h1 {
		font-size: 30px;
	}
	p {
		margin-top: 4px;
		font-size: 15px;
	}
	.saved {
		margin: 0;
		text-align: center;
		font-weight: 800;
	}
	.label {
		font-size: 16px;
		font-weight: 800;
		line-height: 1.35;
	}
	.label + :global(div) {
		margin-top: 10px;
	}
	small {
		display: block;
		font-size: 13px;
		font-weight: 700;
	}
	.packs {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 8px;
	}
	.packs button {
		min-height: 64px;
		padding: 8px 12px;
		border: 2px solid var(--soft);
		border-radius: 14px;
		background: transparent;
		text-align: left;
		font-size: 15px;
		font-weight: 800;
		line-height: 1.25;
	}
	.packs small {
		margin-top: 2px;
	}
	.mixing {
		margin-top: 10px;
	}
	.packs [aria-checked='true'] {
		border-color: var(--main);
		background: var(--main);
		color: var(--main-ink);
	}
	.check {
		display: flex;
		align-items: center;
		gap: 14px;
		cursor: pointer;
	}
	.check input {
		width: 24px;
		height: 24px;
		margin: 0;
		flex-shrink: 0;
		accent-color: var(--main);
	}
	.page {
		padding-bottom: 0;
	}
	.dock {
		position: sticky;
		bottom: 0;
		padding: 12px 0 max(20px, env(safe-area-inset-bottom));
		background: var(--bg);
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	@media (min-width: 760px) {
		h1 {
			font-size: 42px;
		}
	}
</style>
