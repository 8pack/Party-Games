import { describe, expect, it } from 'vitest';
import { addNotice, advance, applyHostAction, viewFor } from './engine.ts';
import { cleanName, isCode } from './names.ts';
import {
	changeSettings,
	defaultSheeple,
	defaultWolf,
	longestRound,
	mostWolves,
	startProblem,
	wolvesFor
} from './settings.ts';
import type { Player, Room } from './types.ts';

const NOW = 10_000_000;
const player = (id: string, joinedAt: number, ago = 0, more: Partial<Player> = {}): Player => ({
	id,
	name: id.toUpperCase(),
	colour: 0,
	deviceHash: `secret-${id}`,
	joinedAt,
	lastSeen: NOW - ago,
	leftAt: null,
	...more
});
const room = (more: Partial<Room['state']> = {}): Room => ({
	code: 'BCDF',
	game: 'sheeple',
	phaseId: 1,
	rev: 1,
	version: 1,
	phaseEndsAt: null,
	lastActionAt: NOW,
	createdAt: 0,
	state: {
		phase: 'lobby',
		settings: defaultSheeple(),
		hostId: 'a',
		scores: {},
		notices: [],
		hostChange: null,
		awakeAt: 0,
		...more
	}
});

describe('passing on the host', () => {
	it('waits 60 seconds online, then picks the connected player who joined first', () => {
		const others = [player('c', 3), player('b', 2), player('d', 1, 50_000)];
		expect(advance(room(), [player('a', 0, 59_000), ...others], [], NOW)).toBeNull();
		const next = advance(room(), [player('a', 0, 60_000), ...others], [], NOW);
		expect(next?.state.hostId).toBe('b');
		expect(next?.state.hostChange).toEqual({ n: 1, to: 'b', why: 'dropped' });
		expect(next?.state.notices.at(-1)?.text).toBe('B is the host now');
	});
	it('waits 5 minutes in person', () => {
		const live = room({ settings: { ...defaultSheeple(), mode: 'live' } });
		expect(advance(live, [player('a', 0, 299_000), player('b', 1)], [], NOW)).toBeNull();
		expect(advance(live, [player('a', 0, 300_000), player('b', 1)], [], NOW)?.state.hostId).toBe('b');
	});
	it('is immediate when the host leaves', () => {
		const next = advance(room(), [player('a', 0, 0, { leftAt: NOW }), player('b', 1)], [], NOW);
		expect(next?.state.hostChange?.why).toBe('left');
	});
	it('does nothing when nobody else is connected', () => {
		expect(advance(room(), [player('a', 0, 90_000), player('b', 1, 90_000)], [], NOW)).toBeNull();
	});
	it('gives the host time after the whole room was asleep', () => {
		const players = [player('a', 0, 900_000), player('b', 1)];
		expect(advance(room({ awakeAt: NOW - 59_000 }), players, [], NOW)).toBeNull();
		expect(advance(room({ awakeAt: NOW - 60_000 }), players, [], NOW)?.state.hostId).toBe('b');
	});
});

describe('host actions', () => {
	const players = [player('a', 0), player('b', 1), player('c', 2), player('d', 3), player('e', 4)];
	it('removes a player with their score', () => {
		const result = applyHostAction(
			room({ scores: { a: 1, b: 5 } }),
			players, [],
			{ type: 'remove', player: 'b' },
			NOW
		);
		expect(result).toMatchObject({ remove: 'b', state: { scores: { a: 1 } } });
	});
	it('never removes the host', () => {
		const action = { type: 'remove', player: 'a' } as const;
		expect(applyHostAction(room(), players, [], action, NOW)).toHaveProperty('error');
	});
	it('refuses a limit below the number of players', () => {
		const set = (maxPlayers: number) =>
			applyHostAction(room(), players, [], { type: 'settings', changes: { maxPlayers } }, NOW);
		expect(set(4)).toHaveProperty('error');
		expect(set(5)).toHaveProperty('state');
	});
	it('hands over to someone in the room only', () => {
		const give = (id: string) =>
			applyHostAction(room(), players, [], { type: 'makeHost', player: id }, NOW);
		expect(give('c')).toMatchObject({ state: { hostId: 'c' } });
		expect(give('zz')).toHaveProperty('error');
	});
	it('keeps only a few notices, with numbers that keep rising', () => {
		let { state } = room();
		for (let i = 0; i < 9; i++) state = addNotice(state, `${i}`, NOW);
		expect(state.notices.map((n) => n.n)).toEqual([5, 6, 7, 8, 9]);
	});
});

describe('what a screen may see', () => {
	it('never includes device hashes, and leaves out people who left', () => {
		const players = [player('a', 0), player('b', 1, 0, { leftAt: NOW }), player('c', 2, 41_000)];
		const view = viewFor(room(), players, [], { player: 'a' }, NOW);
		expect(JSON.stringify(view)).not.toContain('secret');
		expect(view.players.map((p) => [p.id, p.connected])).toEqual([
			['a', true],
			['c', false]
		]);
		expect(viewFor(room(), players, [], 'tv', NOW).you).toBeNull();
	});
});

describe('settings', () => {
	it('accepts allowed values and refuses everything else', () => {
		const s = defaultSheeple();
		expect(changeSettings('sheeple', s, { goal: 15 })?.goal).toBe(15);
		for (const bad of [{ goal: 16 }, { goal: '8' }, { answerTime: 7 }, { wolves: 2 }, { __proto__x: 1 }, null, []])
			expect(changeSettings('sheeple', s, bad)).toBeNull();
		expect(changeSettings('sheeple', s, JSON.parse('{"__proto__":{"goal":5}}'))).toBeNull();
	});
	it('allows at most 1 wolf for every 5 players, and always one', () => {
		const groups = [[3, 9, 1], [10, 14, 2], [15, 19, 3], [20, 20, 4]];
		for (const [from, to, wolves] of groups)
			for (let n = from; n <= to; n++) expect(mostWolves(n)).toBe(wolves);
		expect([1, 2, 4].map((n) => wolvesFor(n, 10))).toEqual([1, 2, 2]);
		expect(changeSettings('wolf', defaultWolf(), { wolves: 5 })).toBeNull();
	});
	it('blocks a start with too few players', () => {
		expect(startProblem('sheeple', 3)).toMatch('at least 4');
		expect(startProblem('sheeple', 4)).toBeNull();
		expect(startProblem('wolf', 2)).toMatch('at least 3');
		expect(startProblem('wolf', 3)).toBeNull();
	});
	it('works out the longest round', () => {
		expect(longestRound(defaultWolf(), 6)).toBe(9);
		expect(longestRound({ ...defaultWolf(), voteTime: 0 }, 6)).toBeNull();
	});
});

describe('names and codes', () => {
	it('tidies names and refuses empty or long ones', () => {
		expect(cleanName('  Jo   Ann ')).toBe('Jo Ann');
		expect(cleanName('\u200b \u202e')).toBeNull();
		expect(cleanName('x'.repeat(17))).toBeNull();
		expect(cleanName(5)).toBeNull();
	});
	it('has no vowels in codes', () => {
		expect(isCode('BCDF')).toBe(true);
		expect(isCode('WOOL')).toBe(false);
	});
});
