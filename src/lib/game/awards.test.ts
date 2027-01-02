import { describe, expect, it } from 'vitest';
import { awardsFor, count, playedLines } from './awards.ts';
import { cueFor } from '../client/cue.ts';
import { advance, applyHostAction, readSubmission, viewFor } from './engine.ts';
import { MOST_REACTIONS, REACTIONS } from './reactions.ts';
import { defaultsFor, type GameId } from './settings.ts';
import type { HostAction, Player, Room, RoomState, Submission } from './types.ts';

const NOW = 1_000_000;
const players: Player[] = [...'abcd'].map((id, i) => ({
	id, name: id.toUpperCase(), colour: i, deviceHash: '', joinedAt: i, lastSeen: NOW, leftAt: null
}));
const roomWith = (game: GameId, state: Partial<RoomState>, phaseId = 5): Room => ({
	code: 'BCDF', game, phaseId, rev: 1, version: 1, phaseEndsAt: null, lastActionAt: NOW, createdAt: NOW,
	state: {
		phase: 'lobby', settings: defaultsFor(game), hostId: 'a', scores: {}, notices: [], hostChange: null, awakeAt: 0, ...state
	}
});
/** Does these one after another, each with a new question or word. The wolf is always b. */
function play(room: Room, ...actions: (HostAction | Partial<RoomState>)[]) {
	for (const [i, step] of actions.entries()) {
		if (!('type' in step)) {
			room = { ...room, state: { ...room.state, ...step } };
			continue;
		}
		const draw = { id: i + 1, text: `Q${i}`, word: 'Apple', category: 'Food', wolfWords: [], dice: [1, 0, 2, 3] };
		const done = applyHostAction(room, players, [], step, NOW, draw);
		if ('error' in done) throw new Error(done.error);
		room = { ...room, game: done.game ?? room.game, state: done.state, phaseId: done.phaseId ?? room.phaseId };
	}
	return room;
}
const titles = (room: Room) => Object.fromEntries(awardsFor(room.state, players).map((a) => [a.title, a.names.join()]));

describe('awards', () => {
	it('count what happened, without touching the old counts', () => {
		const old = { a: { flock: 1 } };
		expect(count(old, { a: { flock: 1, black: 0 }, b: { away: 1 } })).toEqual({ a: { flock: 2 }, b: { away: 1 } });
		expect(old).toEqual({ a: { flock: 1 } });
	});
	it('come from both games in the same room', () => {
		const live = { ...defaultsFor('sheeple'), mode: 'live' as const };
		let room = play(
			roomWith('sheeple', { settings: live }),
			{ type: 'start' },
			{ type: 'wool', player: 'a', on: true },
			{ type: 'wool', player: 'c', on: true },
			{ type: 'sheep', player: 'd', on: true },
			{ type: 'next' },
			{ type: 'wool', player: 'a', on: true }, // d is still the Black Sheep, but didn't become it again
			{ type: 'end' }
		);
		expect(titles(room)).toEqual({ 'Most sheepish': 'A', 'Most often the Black Sheep': 'D', 'Top of the flock': 'A' });
		room = play(room, { type: 'switch' }, { settings: { ...defaultsFor('wolf'), mode: 'live', rounds: 1 } }, { type: 'start' }, { type: 'goOn' });
		room = play(room, { type: 'addVote', player: 'c' }, { type: 'addVote', player: 'c' }, { type: 'goOn' }, { type: 'showWord' });
		expect(titles(room)).toMatchObject({ 'Best liar': 'B', 'Most suspicious': 'C', 'Most sheepish': 'A' });
		expect(awardsFor(room.state, players).find((a) => a.title === 'Most suspicious')!.why).toBe('Got 2 votes while innocent');
	});
	it('come with how many matches and rounds of each game were finished', () => {
		const lines = (room: Room) => playedLines(room.state.played ?? null);
		const wool: HostAction = { type: 'wool', player: 'a', on: true };
		const live = { ...defaultsFor('sheeple'), mode: 'live' as const };
		let room = play(roomWith('sheeple', { settings: live }), { type: 'start' }, { type: 'skip' }, { type: 'end' }, { type: 'again' });
		expect(lines(room)).toEqual([]); // nothing was finished
		room = play(room, { type: 'start' }, wool, { type: 'next' }, { type: 'skip' }, wool, { type: 'next' }, { type: 'end' }, { type: 'again' });
		expect(lines(room)).toEqual(['Sheeple: 1 match, 2 rounds']);
		room = play(room, { type: 'start' }, wool, { type: 'end' }, { type: 'switch' });
		const round: HostAction[] = [{ type: 'goOn' }, { type: 'goOn' }, { type: 'showWord' }];
		room = play(room, { settings: { ...defaultsFor('wolf'), mode: 'live', rounds: 1 } }, { type: 'start' }, ...round, { type: 'next' }, ...round);
		const all = ['Sheeple: 2 matches, 3 rounds', 'Wolf in the Wool: 1 match, 2 rounds'];
		expect(lines(room)).toEqual(all);
		const see = (r: Room) => viewFor(r, players, [], 'tv', NOW).played;
		expect(see(room)).toBeNull();
		expect(playedLines(see(play(room, { type: 'awards' })))).toEqual(all);
	});
	it('are shared by up to three people, and skipped when more are level', () => {
		const tally = (ids: string) => ({ tally: Object.fromEntries([...ids].map((id) => [id, { flock: 2 }])) });
		expect(titles(roomWith('sheeple', tally('abc')))).toEqual({ 'Most sheepish': 'A,B,C' });
		expect(titles(roomWith('sheeple', tally('abcd')))).toEqual({});
	});
	it('open for everyone and then go back to where they were, with the scores kept', () => {
		const start = play(roomWith('wolf', { settings: { ...defaultsFor('wolf'), mode: 'live', rounds: 1 } }), { type: 'start' }, { type: 'goOn' }, { type: 'addVote', player: 'b' }, { type: 'addVote', player: 'b' }, { type: 'goOn' }, { type: 'gotIt', player: 'b', on: true }, { type: 'showWord' });
		expect(start.state.phase).toBe('result');
		const shown = play(start, { type: 'awards' });
		const view = viewFor(shown, players, [], { player: 'c' }, NOW);
		expect(view).toMatchObject({ phase: 'awards', wolf: null, sheeple: null, hasAwards: true, awards: [{ title: 'Word thief', names: ['B'] }] });
		// Nothing in the game underneath can be touched from here.
		expect(play(shown, { type: 'next' }, { type: 'end' }, { type: 'start' }).state).toEqual(shown.state);
		const back = play(shown, { type: 'done' });
		expect([back.state.phase, back.state.scores, back.phaseId]).toEqual(['result', start.state.scores, shown.phaseId + 1]);
	});
	it('need someone to have earned one, and go with a removed player', () => {
		expect(applyHostAction(roomWith('wolf', {}), players, [], { type: 'awards' }, NOW)).toHaveProperty('error');
		const room = play(roomWith('wolf', { tally: { b: { away: 1 } } }), { type: 'remove', player: 'b' });
		expect(room.state.tally).toEqual({});
	});
});

describe('baaing at whoever is giving a clue', () => {
	it('is for the others in the round, and everyone hears it', () => {
		const room = roomWith('wolf', { settings: { ...defaultsFor('wolf'), rounds: 1 } });
		const started = play(room, { type: 'start' }, { type: 'goOn' });
		const speaker = started.state.wolf!.speaker!;
		const [other] = started.state.wolf!.playing.filter((id) => id !== speaker);
		const send = (subs: Submission[], player: string, phaseId = started.phaseId) =>
			readSubmission(started, players, subs, player, { type: 'baa', phaseId });
		expect(started.state.phase).toBe('clue');
		expect(send([], other)).toEqual({ item: 'baa', value: 1 });
		expect(send([], speaker)).toBeNull();
		expect(send([], 'stranger')).toBeNull();
		expect(send([], other, started.phaseId - 1)).toBeNull();
		expect(send([{ player: other, item: 'baa', value: 15 }], other)).toBeNull();
		const see = (subs: Submission[], viewer: 'tv' | { player: string }) => viewFor(started, players, subs, viewer, NOW);
		for (const viewer of ['tv' as const, ...players.map((p) => ({ player: p.id }))]) {
			const loud = see([{ player: other, item: 'baa', value: 2 }], viewer);
			expect(loud.wolf!.baas).toBe(2);
			expect(cueFor(see([], viewer), loud)).toBe('baa');
			expect(cueFor(loud, loud)).toBeNull();
		}
		// It never counts as a clue.
		expect(advance(started, players, [{ player: other, item: 'baa', value: 2 }], NOW)).toBeNull();
	});
});

describe('reactions', () => {
	const send = (room: Room, subs: Submission[], which: unknown, phaseId = room.phaseId) =>
		readSubmission(room, players, subs, 'b', { type: 'react', which, phaseId });
	it('add up on the screen they were sent from, with a limit each', () => {
		const room = roomWith('sheeple', { phase: 'over' });
		const subs = [{ player: 'b', item: 'react:0', value: 2 }, { player: 'c', item: 'react:0', value: 1 }];
		expect(send(room, subs, 0)).toEqual({ item: 'react:0', value: 3 });
		expect(viewFor(room, players, subs, 'tv', NOW).reactions).toEqual([3, 0, 0, 0, 0, 0]);
		expect(send(room, [{ player: 'b', item: 'react:0', value: MOST_REACTIONS }], 0)).toBeNull();
		expect(send(room, [], 0, room.phaseId - 1)).toBeNull();
	});
	it('only take the ones on offer, and never while people are still answering', () => {
		const room = roomWith('sheeple', { phase: 'over' });
		for (const which of [REACTIONS.length, -1, 0.5, '0', null]) expect(send(room, [], which)).toBeNull();
		for (const phase of ['lobby', 'answer', 'word', 'clue', 'talk'] as const) {
			expect(send(roomWith('wolf', { phase }), [], 0)).toBeNull();
			expect(viewFor(roomWith('wolf', { phase }), players, [], 'tv', NOW).reactions).toBeNull();
		}
	});
});
