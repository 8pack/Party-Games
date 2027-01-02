import { describe, expect, it } from 'vitest';
import { advance, applyHostAction, viewFor } from './engine.ts';
import { defaultSheeple, type SheepleSettings } from './settings.ts';
import { findTypos, GRACE, groupAnswers, oneEditApart, readSubmission, scoreGroups } from './sheeple.ts';
import type { HostAction, PlainAction, Player, Room, Step, Submission } from './types.ts';

/** A room played with the rules alone. Players are a, b, c... and a is the host. */
class Table {
	now = 1_000_000;
	players: Player[];
	subs: Submission[] = [];
	room: Room;
	error = '';
	private asked = 0;

	constructor(size: number, settings: Partial<SheepleSettings> = {}) {
		this.players = [...'abcdefghijklmnopqrst'].slice(0, size).map((id, i) => this.person(id, i));
		this.room = {
			code: 'BCDF', game: 'sheeple', phaseId: 1, rev: 1, version: 1, phaseEndsAt: null,
			lastActionAt: 0, createdAt: 0,
			state: {
				phase: 'lobby', settings: { ...defaultSheeple(), ...settings }, hostId: 'a', scores: {},
				notices: [], hostChange: null, awakeAt: 0
			}
		};
	}
	person = (id: string, joinedAt: number): Player => ({
		id, name: id.toUpperCase(), colour: 0, deviceHash: '', joinedAt, lastSeen: this.now, leftAt: null
	});
	get game() { return this.room.state.sheeple!; }
	get phase() { return this.room.state.phase; }
	get scores() { return this.room.state.scores; }
	find = (id: string) => this.players.find((p) => p.id === id)!;

	private apply(step: Step) {
		if (step.phaseId) this.subs = [];
		this.room = {
			...this.room, state: step.state, phaseId: step.phaseId ?? this.room.phaseId,
			phaseEndsAt: step.phaseEndsAt === undefined ? this.room.phaseEndsAt : step.phaseEndsAt
		};
	}
	host(action: HostAction | PlainAction) {
		const act = typeof action === 'string' ? { type: action } : action;
		const question = { id: ++this.asked, text: `Question ${this.asked}` };
		const result = applyHostAction(this.room, this.players, this.subs, act, this.now, question);
		this.error = 'error' in result ? result.error : '';
		if ('error' in result) return this;
		this.apply(result);
		if (result.remove) {
			this.players = this.players.filter((p) => p.id !== result.remove);
			this.subs = this.subs.filter((s) => s.player !== result.remove);
		}
		if (result.unvote) this.subs = this.subs.filter((s) => s.item !== result.unvote);
		return this;
	}
	send(player: string, body: Record<string, unknown>) {
		const sent = readSubmission(this.room, this.subs, player, { phaseId: this.room.phaseId, ...body });
		if (sent && !('error' in sent)) {
			this.subs = this.subs.filter((s) => s.player !== player || s.item !== sent.item);
			this.subs.push({ player, ...sent });
		}
		return sent;
	}
	/** Moves time on. Everyone not in `away` stays connected. */
	wait(ms = 0, away: string[] = []) {
		this.now += ms;
		for (const p of this.players) if (!away.includes(p.id)) p.lastSeen = this.now;
		const step = advance(this.room, this.players, this.subs, this.now);
		if (step) this.apply(step);
		return !!step;
	}
	/** Everyone answers in order: 'towel', 'towel', ... An empty one doesn't answer. */
	answer(...texts: string[]) {
		texts.forEach((text, i) => text && this.send(this.game.playing[i], { type: 'answer', text }));
		if (texts.includes('')) this.wait(60_000);
		else this.wait();
		return this;
	}
	/** A whole round with no matches. */
	round(...texts: string[]) {
		return this.answer(...texts).host('toVote');
	}
	view = (id: string) => viewFor(this.room, this.players, this.subs, { player: id }, this.now);
}
const start = (size: number, settings?: Partial<SheepleSettings>) => new Table(size, settings).host('start');
const as = (...texts: string[]) => texts.map((text, i) => ({ player: String(i), text }));
const id = (a: string, b: string) => JSON.stringify([a, b].sort());

describe('comparing answers', () => {
	it('merges identical answers, ignoring capitals and extra spaces', () => {
		const groups = groupAnswers(as('Beach  Towel', ' beach towel', 'Towel'), []);
		expect(groups.map((g) => g.members.length)).toEqual([2, 1]);
		expect(groups[0].label).toBe('Beach  Towel');
	});
	it('spots exactly one edit', () => {
		for (const [a, b] of [['towel', 'towl'], ['towel', 'towels'], ['towel', 'vowel'], ['towel', 'owel']])
			expect([oneEditApart(a, b), oneEditApart(b, a)], `${a} ${b}`).toEqual([true, true]);
		for (const [a, b] of [['towel', 'towel'], ['towel', 'toewl'], ['towel', 'tow'], ['towel', 'bowls']])
			expect(oneEditApart(a, b), `${a} ${b}`).toBe(false);
	});
	it('suggests typos only when both have at least 4 letters', () => {
		const t = start(6).answer('towel', 'Towl', 'cat', 'cats', 'bees', 'beer');
		expect(findTypos(t.game).map((m) => m.id)).toEqual([id('towel', 'towl'), id('bees', 'beer')]);
		t.host({ type: 'apart', id: id('bees', 'beer') });
		t.host({ type: 'match', a: 'towel', b: 'towl' });
		expect(findTypos(t.game)).toEqual([]);
	});
});

describe('scoring', () => {
	const score = (...sizes: number[]) =>
		scoreGroups(sizes.map((n, i) => ({ key: `${i}`, label: '', members: as(...Array(n).fill('x')).map((m) => ({ ...m, player: `${i}` })) })));
	it('gives wool to one biggest group of at least 2', () => {
		expect(score(3, 2, 2).won).toBe('0');
		expect(score(2, 2, 1).won).toBeNull();
		expect(score(1, 1, 1).won).toBeNull();
		expect(score().won).toBeNull();
	});
	it('finds a Black Sheep only when exactly one answer stands alone', () => {
		expect(score(2, 2).loner).toBeNull();
		expect(score(3, 1).loner).toBe('1');
		expect(score(3, 1, 1).loner).toBeNull();
	});
	it('keeps the old Black Sheep until someone replaces them', () => {
		const t = start(5).round('x', 'x', 'x', 'x', 'y');
		expect(t.game.blackSheep).toBe('e');
		expect(t.scores).toEqual({ a: 1, b: 1, c: 1, d: 1, e: 0 });
		t.host('next').round('x', 'x', 'x', 'p', 'q');
		expect(t.game.blackSheep).toBe('e');
		t.host('next').round('x', 'x', 'x', 'x', 'x');
		expect(t.game.blackSheep).toBe('e');
		t.host('next').round('y', 'x', 'x', 'x', 'x');
		expect(t.game.blackSheep).toBe('a');
	});
	it('leaves blank answers out of everything', () => {
		const t = start(4).round('x', 'x', 'x', '');
		expect(t.game.blackSheep).toBeNull();
		expect(t.scores.d).toBe(0);
		expect(t.game.result!.groups).toHaveLength(1);
	});
	it('copes with nobody answering', () => {
		const t = start(4).round('', '', '', '');
		expect(t.phase).toBe('results');
		expect(t.game.result).toMatchObject({ groups: [], won: null, loner: null });
	});
});

describe('matching and voting', () => {
	const setUp = () =>
		start(6)
			.answer('towel', 'towel', 'towl', 'sunscreen', 'sun cream', 'lotion')
			.host({ type: 'match', a: 'towl', b: 'towel' })
			.host({ type: 'match', a: 'sunscreen', b: 'sun cream' })
			.host({ type: 'match', a: 'sun cream', b: 'lotion' });
	const vote = (t: Table, match: string, ...votes: [string, boolean][]) =>
		votes.forEach(([who, same]) => t.send(who, { type: 'vote', id: match, same }));

	it('chains matches: A with B and B with C is one group', () => {
		const t = setUp().host('toVote');
		for (const m of t.game.merges) vote(t, m.id, ['b', true]);
		t.host('closeVote');
		expect(t.game.result!.groups.map((g) => g.members.length)).toEqual([3, 3]);
		expect(t.game.result!.won).toBeNull(); // level
	});
	it('counts only the matches that passed', () => {
		const t = setUp().host('toVote');
		vote(t, id('towel', 'towl'), ['b', true], ['c', true], ['d', false]);
		vote(t, id('sunscreen', 'sun cream'), ['b', true], ['c', false]); // a tie fails
		t.host('closeVote'); // and no votes fails
		expect(t.game.result!.groups.map((g) => g.members.length)).toEqual([3, 1, 1, 1]);
		expect(t.game.result!.votedDown).toEqual(['Sun cream and Sunscreen', 'Lotion and Sun cream']);
		expect(t.scores).toMatchObject({ a: 1, b: 1, c: 1, d: 0 });
	});
	it('never counts the host, even if they voted before taking over', () => {
		const t = setUp().host('toVote');
		const match = id('towel', 'towl');
		expect(t.send('a', { type: 'vote', id: match, same: true })).toHaveProperty('error');
		vote(t, match, ['b', true], ['c', false], ['d', true]);
		expect(t.view('c').sheeple!.board!.matches[0]).toMatchObject({ yes: 2, no: 1, mine: false });
		t.host({ type: 'makeHost', player: 'b' });
		expect(t.view('b').sheeple!.board!.matches[0]).toMatchObject({ yes: 1, no: 1 });
	});
	it('keeps votes while the host edits, but not for a match that was undone', () => {
		const t = setUp().host('toVote');
		const [first, second] = t.game.merges.map((m) => m.id);
		vote(t, first, ['b', true]);
		vote(t, second, ['b', true]);
		t.host('editMatches').host({ type: 'undo', id: second });
		t.host({ type: 'match', a: 'sunscreen', b: 'sun cream' }).host('toVote');
		const matches = t.view('b').sheeple!.board!.matches;
		expect(matches.find((m) => m.id === first)).toMatchObject({ yes: 1 });
		expect(matches.find((m) => m.id === second)).toMatchObject({ yes: 0, mine: null });
	});
	it('deletes votes when a match is undone during the vote', () => {
		const t = setUp().host('toVote');
		vote(t, id('towel', 'towl'), ['b', true]);
		t.host({ type: 'undo', id: id('towel', 'towl') });
		expect(t.subs).toEqual([]);
		expect(t.send('b', { type: 'vote', id: id('towel', 'towl'), same: true })).toBeNull();
	});
	it('ignores votes from an earlier phase', () => {
		const t = setUp().host('toVote');
		const phaseId = t.room.phaseId - 1;
		expect(t.send('b', { type: 'vote', phaseId, id: id('towel', 'towl'), same: true })).toBeNull();
	});
});

describe('ending the vote', () => {
	const voting = (size: number, settings?: Partial<SheepleSettings>, matches = 1) => {
		const words = ['towel', 'towl', 'cat', 'kitten', ...Array(size).fill('x')].slice(0, size);
		const t = start(size, settings).answer(...words).host({ type: 'match', a: 'towel', b: 'towl' });
		if (matches > 1) t.host({ type: 'match', a: 'cat', b: 'kitten' });
		return t.host('toVote');
	};
	const vote = (t: Table, who: string, same = true, n = 0) =>
		[...who].forEach((p) => t.send(p, { type: 'vote', id: t.game.merges[n].id, same }));

	it('gives 10 seconds for each match by default', () => {
		const t = voting(6, {}, 2);
		expect(t.room.phaseEndsAt! - t.now).toBe(20_000);
		expect(t.wait(20_400)).toBe(false);
		expect(t.wait(100)).toBe(true);
		expect(t.phase).toBe('results');
	});
	it('still needs more than half of the votes cast when time runs out', () => {
		const t = voting(6);
		vote(t, 'bc');
		vote(t, 'd', false);
		t.wait(11_000);
		expect(t.game.result!.votedDown).toEqual([]);
		const u = voting(6);
		vote(u, 'b');
		vote(u, 'c', false);
		u.wait(11_000);
		expect(u.game.result!.votedDown).toHaveLength(1);
	});
	it('ends early once 75% of voters agree on every match, either way', () => {
		const t = voting(9, {}, 2); // 8 voters, so 6 must agree
		expect(t.view('b').sheeple!.voting).toMatchObject({ voters: 8, need: 6 });
		vote(t, 'bcdefg');
		expect(t.wait()).toBe(false); // the second match is still open
		vote(t, 'bcdef', false, 1);
		vote(t, 'g', true, 1);
		expect(t.wait()).toBe(false); // 5 of 8
		vote(t, 'h', false, 1);
		expect(t.wait()).toBe(true);
		expect(t.game.result!.votedDown).toEqual(['Kitten and Cat']);
	});
	it('does not count dropped players towards the 75%', () => {
		const t = voting(6, { matchTime: 0 });
		vote(t, 'bcd');
		expect(t.wait()).toBe(false);
		expect(t.wait(41_000, ['f'])).toBe(true); // 3 of the 4 still here
	});
	it('leaves it to the host when both are off', () => {
		const t = voting(5, { matchTime: 0, matchMajority: false });
		vote(t, 'bcde');
		expect(t.room.phaseEndsAt).toBeNull();
		expect(t.wait(600_000)).toBe(false);
		expect(t.host('closeVote').phase).toBe('results');
	});
	it('holds everything while paused, then carries on with the time that was left', () => {
		const t = voting(5);
		t.wait(4_000);
		t.host('pause');
		vote(t, 'bcde');
		expect(t.wait(300_000)).toBe(false);
		expect(t.view('b').sheeple!.voting!.paused).toEqual({ left: 6_000 });
		vote(t, 'de', false);
		t.host('resume');
		expect(t.room.phaseEndsAt).toBe(t.now + 6_000);
		expect(t.wait(6_000)).toBe(false);
		expect(t.wait(500)).toBe(true);
	});
	it('starts afresh after the host edits a paused vote', () => {
		const t = voting(5).host('pause').host('editMatches').host('toVote');
		expect(t.game.paused).toBeNull();
		expect(t.room.phaseEndsAt).toBe(t.now + 10_000);
	});
});

describe('in person', () => {
	const live = (size = 4, settings: Partial<SheepleSettings> = {}) => start(size, { mode: 'live', ...settings });
	const wool = (t: Table, ids: string, on = true) => [...ids].forEach((player) => t.host({ type: 'wool', player, on }));

	it('shows the question with no timer', () => {
		const t = live();
		expect([t.phase, t.room.phaseEndsAt]).toEqual(['live', null]);
		expect(t.view('b').sheeple).toMatchObject({ answering: null, marks: { won: [], blackSheep: null } });
	});
	it('counts what the host tapped, once, when the next question starts', () => {
		const t = live();
		wool(t, 'abb');
		wool(t, 'c');
		wool(t, 'c', false);
		t.host({ type: 'sheep', player: 'd', on: true });
		expect(t.scores).toEqual({ a: 0, b: 0, c: 0, d: 0 });
		t.host('next');
		expect(t.scores).toEqual({ a: 1, b: 1, c: 0, d: 0 });
		expect(t.game).toMatchObject({ round: 2, blackSheep: 'd', marks: { won: [], blackSheep: 'd' } });
	});
	it('forgets the taps when a question is skipped', () => {
		const t = live();
		wool(t, 'a');
		t.host({ type: 'sheep', player: 'd', on: true }).host('skip');
		expect(t.scores.a).toBe(0);
		expect(t.game).toMatchObject({ round: 1, blackSheep: null, marks: { won: [], blackSheep: null } });
	});
	it('wins as online does: not as the Black Sheep, and not while level', () => {
		const t = live(4, { goal: 5 });
		t.host({ type: 'sheep', player: 'a', on: true });
		for (let i = 0; i < 5; i++) {
			wool(t, 'a');
			t.host('next');
		}
		expect([t.phase, t.scores.a]).toEqual(['live', 5]);
		for (let i = 0; i < 5; i++) {
			wool(t, 'bc');
			t.host('next');
		}
		expect(t.phase).toBe('tie');
		t.host('next');
		expect([t.phase, t.game.tiebreak]).toEqual(['live', true]);
		wool(t, 'c');
		t.host('next');
		expect(t.game.end).toEqual({ winner: { id: 'c', name: 'C' }, rounds: 11 });
	});
	it('ignores locked phones, and keeps those players in the next round', () => {
		const t = live();
		expect(t.wait(250_000, ['b', 'c', 'd'])).toBe(false);
		wool(t, 'b');
		t.host('next');
		expect(t.error).toBe('');
		expect(t.game.playing).toEqual(['a', 'b', 'c', 'd']);
	});
	it('counts the taps for the last question when the host ends the game', () => {
		const t = live();
		wool(t, 'b');
		expect(t.host('end').game.end).toEqual({ winner: { id: 'b', name: 'B' }, rounds: 1 });
	});
	it('brings late joiners in at the next question', () => {
		const t = live();
		t.players.push(t.person('z', 99));
		wool(t, 'z');
		expect(t.error).toMatch('next question');
		t.host('next');
		wool(t, 'z');
		expect(t.game.marks!.won).toEqual(['z']);
	});
	it('forgets a removed player', () => {
		const t = live(5);
		wool(t, 'b');
		t.host({ type: 'sheep', player: 'b', on: true }).host({ type: 'remove', player: 'b' }).host('next');
		expect(t.scores).toEqual({ a: 0, c: 0, d: 0, e: 0 });
		expect(t.game.blackSheep).toBeNull();
	});
	it('lets the host change the goal during a game', () => {
		expect(live().host({ type: 'settings', changes: { goal: 5 } }).error).toBe('');
	});
});

describe('the chat after the game', () => {
	const hi = { type: 'say', text: ' Well  played ' };
	const chat = (t: Table, id: string) => viewFor(t.room, t.players, t.subs, { player: id }, t.now).sheeple!.chat;
	it('opens once the game is over, latecomers too', () => {
		const t = start(4).round('x', 'x', 'y', 'y');
		expect([t.send('a', hi), chat(t, 'a')]).toEqual([null, null]);
		t.host('end');
		t.players.push(t.person('z', 99));
		expect(t.send('z', hi)).toEqual({ item: 'say', value: 'Well played' });
		expect(t.send('a', { type: 'say', text: '  ' })).toHaveProperty('error');
		t.subs = [{ player: 'z', item: 'say:1', value: 'Well played' }];
		expect(chat(t, 'a')).toEqual([{ id: 'say:1', player: 'z', text: 'Well played' }]);
		expect(viewFor(t.room, t.players, t.subs, 'tv', t.now).sheeple!.chat).toBeNull();
	});
	it('stays shut in person', () => {
		const t = start(4, { mode: 'live' }).host('end');
		expect([t.phase, t.send('a', hi), chat(t, 'a')]).toEqual(['over', null, null]);
	});
});

describe('winning', () => {
	const at = (scores: Record<string, number>, blackSheep: string | null = null) => {
		const t = start(4).round('x', 'x', 'y', 'y'); // nobody scores
		t.room.state = { ...t.room.state, scores, sheeple: { ...t.game, blackSheep } };
		return t.host('next');
	};
	it('ends when one player is clearly ahead with enough wool', () => {
		const t = at({ a: 8, b: 7, c: 0, d: 0 });
		expect(t.phase).toBe('over');
		expect(t.game.end).toEqual({ winner: { id: 'a', name: 'A' }, rounds: 1 });
	});
	it('never lets the Black Sheep win', () => {
		expect(at({ a: 12, b: 7, c: 0, d: 0 }, 'a').phase).toBe('answer');
		expect(at({ a: 12, b: 8, c: 0, d: 0 }, 'a').game.end?.winner?.id).toBe('b');
	});
	it('plays one question at a time while the leaders are level', () => {
		const t = at({ a: 8, b: 8, c: 7, d: 0 });
		expect(t.phase).toBe('tie');
		expect(t.view('c').sheeple!.standing).toEqual({ tie: ['a', 'b'] });
		t.host('next');
		expect(t.game.tiebreak).toBe(true);
		t.round('x', 'x', 'x', 'y').host('next'); // still level, on 9 each
		expect([t.phase, t.game.tiebreak]).toEqual(['answer', true]);
		t.round('x', 'y', 'x', 'x').host('next');
		expect(t.game.end?.winner?.id).toBe('a');
	});
	it('ends early for the clear leader who is not the Black Sheep, or as a tie', () => {
		const early = (scores: Record<string, number>, sheep: string | null) => {
			const t = start(4);
			t.room.state = { ...t.room.state, scores, sheeple: { ...t.game, blackSheep: sheep } };
			return t.host('end').game.end;
		};
		expect(early({ a: 5, b: 3, c: 2, d: 0 }, 'a')?.winner?.id).toBe('b');
		expect(early({ a: 5, b: 3, c: 3, d: 0 }, 'a')?.winner).toBeNull();
		expect(early({ a: 5, b: 3, c: 3, d: 0 }, null)).toMatchObject({ winner: { id: 'a' }, rounds: 0 });
	});
	it('goes back to the lobby to play again', () => {
		const t = at({ a: 8, b: 7, c: 0, d: 0 }).host('again');
		expect([t.phase, t.game, t.scores]).toEqual(['lobby', null, {}]);
	});
});

describe('timers and dropping out', () => {
	it('waits for a dropped player until the timer runs out, then leaves them blank', () => {
		const t = start(4);
		for (const p of ['a', 'b', 'c']) t.send(p, { type: 'answer', text: 'x' });
		expect(t.wait(45_000, ['d'])).toBe(false);
		expect(t.wait(GRACE - 1, ['d'])).toBe(false);
		expect(t.wait(1, ['d'])).toBe(true);
		expect(t.view('a').sheeple!.board!.blank).toEqual(['d']);
	});
	it('does not wait for a dropped player when the timer is off', () => {
		const t = start(4, { answerTime: 0 });
		expect(t.room.phaseEndsAt).toBeNull();
		for (const p of ['a', 'b', 'c']) t.send(p, { type: 'answer', text: 'x' });
		expect(t.wait(39_000, ['d'])).toBe(false);
		expect(t.wait(1_000, ['d'])).toBe(true);
		expect(t.phase).toBe('match');
	});
	it('does not move on by itself when everybody has dropped', () => {
		const t = start(4, { answerTime: 0 });
		expect(t.wait(50_000, ['a', 'b', 'c', 'd'])).toBe(false);
	});
	it('counts what someone typed but had not locked again', () => {
		const t = start(4);
		t.send('a', { type: 'answer', text: 'towel', locked: false });
		t.wait(47_000);
		expect(t.game.answers).toEqual([{ player: 'a', text: 'towel' }]);
	});
	it('does not wait for someone who left', () => {
		const t = start(5);
		for (const p of ['a', 'b', 'c', 'd']) t.send(p, { type: 'answer', text: 'x' });
		t.find('e').leftAt = t.now;
		expect(t.wait()).toBe(true);
	});
	it('sits dropped players out from the next round, with their score kept', () => {
		const t = start(5).round('x', 'x', 'x', 'y', 'x');
		t.wait(41_000, ['e']);
		t.host('next');
		expect(t.game.playing).toEqual(['a', 'b', 'c', 'd']);
		expect(t.scores.e).toBe(1);
		expect(t.send('e', { type: 'answer', text: 'x' })).toBeNull();
		t.wait();
		t.round('x', 'x', 'x', 'x').host('next');
		expect(t.game.playing).toContain('e');
	});
	it('starts late joiners level with last place', () => {
		const t = start(4).round('x', 'x', 'x', 'x');
		t.players.push(t.person('z', 99));
		t.host('next');
		expect(t.scores.z).toBe(1);
	});
	it('goes to the lobby with a reason when too few are left', () => {
		const t = start(4);
		t.find('d').leftAt = t.now;
		t.wait();
		expect(t.phase).toBe('lobby');
		expect(t.room.state.notices.at(-1)?.text).toMatch('at least 4 players');
	});
	it('holds the next round, without ending the game, while too few are connected', () => {
		const t = start(4).round('x', 'x', 'x', 'y');
		t.wait(41_000, ['d']);
		t.host('next');
		expect([t.phase, t.error]).toEqual(['results', 'Only 3 players are connected. Sheeple needs at least 4.']);
	});
});

describe('running a round', () => {
	it('names a different shepherd each round, in turn', () => {
		const t = start(4);
		const seen = [t.game.shepherd];
		for (let i = 0; i < 4; i++) {
			t.round('x', 'x', 'y', 'y').host('next');
			seen.push(t.game.shepherd);
		}
		expect(seen).toEqual(['a', 'b', 'c', 'd', 'a']);
	});
	it('goes on without the slow ones once someone has answered', () => {
		const t = start(4).host('goOn');
		expect(t.error).toMatch('at least one');
		t.send('b', { type: 'answer', text: 'x' });
		expect(t.host('goOn').phase).toBe('match');
	});
	it('skips a question in the same round', () => {
		const t = start(4);
		const before = t.game.question;
		t.host('skip');
		expect(t.game).toMatchObject({ round: 1, shepherd: 'a' });
		expect(t.game.question).not.toBe(before);
		expect(t.room.state.used).toHaveLength(2);
	});
	const set = (changes: Partial<SheepleSettings>) => ({ type: 'settings', changes }) as const;
	const queued = (t: Table, id = 'a') => t.view(id).queued;
	const news = (t: Table, id: string) => t.view(id).notices.map((n) => n.text);
	it('saves settings changed during a question until the next one, and tells everyone then', () => {
		const t = start(4).host(set({ goal: 5 })).host(set({ answerTime: 15, packs: ['food'] }));
		expect(t.error).toBe('');
		expect(t.room.state.settings).toMatchObject({ goal: 8, answerTime: 45, packs: ['mixed'] });
		expect([queued(t), queued(t, 'b')]).toEqual([{ goal: 5, answerTime: 15, packs: ['food'] }, null]);
		// Putting one back takes it out of the queue.
		t.host(set({ packs: ['mixed'] }));
		expect(queued(t)).toEqual({ goal: 5, answerTime: 15 });
		t.round('x', 'x', 'y', 'y');
		expect([t.phase, t.room.state.settings]).toMatchObject(['results', { goal: 8, answerTime: 45 }]);
		expect(news(t, 'b')).toEqual([]);
		t.host('next');
		expect([t.phase, t.room.phaseEndsAt, queued(t)]).toEqual(['answer', t.now + 15_000, null]);
		expect(t.room.state.settings).toMatchObject({ goal: 5, answerTime: 15 });
		for (const id of 'ab') expect(news(t, id)).toEqual(['New settings · Wool to win: 5 · Time to answer: 15s']);
	});
	it('changes them at once between questions, and tells everyone but the host', () => {
		const t = start(4).round('x', 'x', 'y', 'y').host(set({ goal: 6 }));
		expect([t.room.state.settings, queued(t)]).toMatchObject([{ goal: 6 }, null]);
		expect([news(t, 'a'), news(t, 'b')]).toEqual([[], ['New settings · Wool to win: 6']]);
		t.host(set({ goal: 6 })); // nothing new
		t.host(set({ packs: ['food'], maxPlayers: 9, matchTime: 0, answerTime: 0, goal: 7 }));
		expect(news(t, 'b').slice(1)).toEqual(['New settings · Theme packs: Food and drink · Most players: 9 · Wool to win: 7 · 2 more']);
	});
	it('uses saved settings at once when the question is skipped', () => {
		const t = start(4).host(set({ answerTime: 15 })).host('skip');
		expect([t.phase, t.room.phaseEndsAt, queued(t)]).toEqual(['answer', t.now + 15_000, null]);
	});
	it('changes how you play once back in the lobby', () => {
		const t = start(4).host(set({ mode: 'live', goal: 5 })).round('x', 'x', 'y', 'y').host('next');
		expect(t.room.state.settings).toMatchObject({ mode: 'online', goal: 5 });
		expect(queued(t)).toEqual({ mode: 'live' });
		t.host('end').host('again');
		expect([t.phase, t.room.state.settings.mode, queued(t)]).toEqual(['lobby', 'live', null]);
	});
	it('never makes the room smaller than the people in it', () => {
		const t = start(4).host(set({ maxPlayers: 4 }));
		t.players.push(t.person('z', 99));
		t.round('x', 'x', 'y', 'y').host('next');
		expect(t.room.state.settings.maxPlayers).toBe(5);
		expect(t.host(set({ maxPlayers: 4 })).error).toMatch('already 5');
	});
	it('drops saved settings when the room moves to the other game, except the packs', () => {
		const t = start(4).host(set({ mode: 'live', goal: 5, packs: ['food'] })).host('switch');
		expect(t.room.state.settings).toMatchObject({ mode: 'online', packs: ['food'] });
		expect(t.room.state.queued).toBeUndefined();
	});
	it('forgets a removed player, their answer and their matches', () => {
		const t = start(5).answer('x', 'x', 'y', 'zebra', 'x').host({ type: 'match', a: 'y', b: 'zebra' });
		t.host({ type: 'remove', player: 'd' });
		expect(t.game.merges).toEqual([]);
		expect(JSON.stringify(t.view('b').sheeple)).not.toContain('zebra');
	});
	it('refuses to start with too few', () => {
		expect(start(3).error).toMatch('at least 4');
	});
});

describe('secrets', () => {
	it('sends nobody else an answer until answering ends', () => {
		const t = start(4);
		t.send('b', { type: 'answer', text: 'hush' });
		expect(t.view('b').sheeple!.answering!.mine).toEqual({ text: 'hush', locked: true });
		for (const p of ['a', 'c', 'd']) {
			expect(JSON.stringify(t.view(p))).not.toContain('hush');
			expect(t.view(p).sheeple!.answering!.locked).toEqual(['b']);
		}
		expect(JSON.stringify(viewFor(t.room, t.players, t.subs, 'tv', t.now))).not.toContain('hush');
	});
	it('refuses empty and long answers', () => {
		const t = start(4);
		for (const text of ['', '   ', 'x'.repeat(41), 5, null])
			expect(t.send('a', { type: 'answer', text })).toHaveProperty('error');
	});
	it('shows typing slips to the host only', () => {
		const t = start(4).answer('towel', 'towl', 'x', 'x');
		expect(t.view('a').sheeple!.board!.typos).toHaveLength(1);
		expect(t.view('b').sheeple!.board!.typos).toEqual([]);
	});
});

it('plays a full game to 8 with 4 and with 20 players', () => {
	for (const size of [4, 20]) {
		const t = start(size);
		// a and b always agree with the crowd until the end, when b drifts off.
		for (let i = 0; i < 20 && t.phase !== 'over'; i++) {
			const texts = t.game.playing.map((p, n) => (n === (i % (size - 1)) + 1 ? 'odd' : 'flock'));
			t.round(...texts).host('next');
			if (t.phase === 'tie') t.host('next');
		}
		expect(t.phase).toBe('over');
		expect(t.game.end!.winner!.id).toBe('a');
		expect(t.scores.a).toBeGreaterThanOrEqual(8);
	}
});
