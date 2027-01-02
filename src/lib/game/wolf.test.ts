import { describe, expect, it } from 'vitest';
import { advance, applyHostAction, needsDraw, readSubmission, viewFor } from './engine.ts';
import { defaultWolf, SEES, wolfGoal, type WolfSettings } from './settings.ts';
import type { HostAction, PlainAction, Player, Room, Step, Submission, WolfView, Word } from './types.ts';
import { cueFor } from '../client/cue.ts';
import { scenesOf } from './tv.ts';
import { PACK_WORDS } from '../server/packs.ts';
import { WORDS } from '../server/words.ts';
import { alreadySaid, givesAway, letters, pointsFor, toldLines, whoIsOut } from './wolf.ts';

const WORD = 'Zandcastle';
const CATEGORY = 'Beachcat';

/** A room played with the rules alone. a is the host. The wolves are chosen by name. */
class Table {
	now = 1_000_000;
	players: Player[];
	subs: Submission[] = [];
	room: Room;
	error = '';
	private dealt = 0;
	private said = 0;

	constructor(size: number, public wolves: string, settings: Partial<WolfSettings> = {}) {
		this.players = [...'abcdefghijklmnopqrst'].slice(0, size).map((id, i) => ({
			id, name: `Name-${id}`, colour: 0, deviceHash: `device-${id}`, joinedAt: i, lastSeen: this.now, leftAt: null
		}));
		this.room = {
			code: 'BCDF', game: 'wolf', phaseId: 1, rev: 1, version: 1, phaseEndsAt: null,
			lastActionAt: 0, createdAt: 0,
			state: {
				phase: 'lobby', settings: { ...defaultWolf(), wolves: wolves.length, ...settings }, hostId: 'a',
				scores: {}, notices: [], hostChange: null, awakeAt: 0
			}
		};
	}
	get game() { return this.room.state.wolf!; }
	get phase() { return this.room.state.phase; }
	get scores() { return this.room.state.scores; }
	find = (id: string) => this.players.find((p) => p.id === id)!;

	private draw(): Word {
		const n = ++this.dealt;
		const live = this.room.state.settings.mode === 'live';
		const ready = this.players.filter((p) => !p.leftAt && (live || this.now - p.lastSeen < 40_000));
		return {
			id: n, word: n === 1 ? WORD : `Word${'xyzvw'[n % 5]}`, category: CATEGORY,
			wolfWords: [...'abcdefghi'].map((c) => `Given${c}`),
			dice: ready.map((p) => (this.wolves.includes(p.id) ? this.wolves.indexOf(p.id) : 100))
		};
	}
	private apply(step: Step) {
		if (step.phaseId) this.subs = [];
		this.room = {
			...this.room, state: step.state, game: step.game ?? this.room.game, phaseId: step.phaseId ?? this.room.phaseId,
			phaseEndsAt: step.phaseEndsAt === undefined ? this.room.phaseEndsAt : step.phaseEndsAt
		};
	}
	host(action: HostAction | PlainAction) {
		const act = typeof action === 'string' ? { type: action } : action;
		const result = applyHostAction(this.room, this.players, this.subs, act, this.now, this.draw());
		this.error = 'error' in result ? result.error : '';
		if ('error' in result) return this;
		this.apply(result);
		if (result.remove) this.players = this.players.filter((p) => p.id !== result.remove);
		return this;
	}
	/** Moves time on. Everyone not in `away` stays connected. */
	wait(ms = 0, away = '') {
		this.now += ms;
		for (const p of this.players) if (!away.includes(p.id)) p.lastSeen = this.now;
		const draw = needsDraw(this.room, this.players) ? this.draw() : undefined;
		const step = advance(this.room, this.players, this.subs, this.now, draw);
		if (step) this.apply(step);
		return !!step;
	}
	send(player: string, body: Record<string, unknown>) {
		const sent = readSubmission(this.room, this.players, this.subs, player, { phaseId: this.room.phaseId, ...body });
		if (sent && !('error' in sent)) {
			const item = sent.item === 'say' ? `say:${++this.said}` : sent.item;
			this.subs = this.subs.filter((s) => s.player !== player || s.item !== item);
			this.subs.push({ player, item, value: sent.value });
		}
		return sent;
	}
	ready() {
		for (const id of this.game.playing) this.send(id, { type: 'ready' });
		this.wait();
		return this;
	}
	/** Everyone gives a different clue, for one round. */
	clues(text = 'clue') {
		while (this.phase === 'clue') {
			const sent = this.send(this.game.speaker!, { type: 'clue', text: `${text}${this.game.speaker}${this.game.clueRound}` });
			if (!sent || 'error' in sent) throw new Error(`No clue from ${this.game.speaker}: ${sent?.error}`);
			this.wait();
		}
		return this;
	}
	/** Straight to the vote. */
	toVote() {
		this.ready().clues();
		while (this.phase === 'said') this.host('goOn').clues();
		if (this.phase === 'talk') this.host('toVote');
		return this;
	}
	/** 'b' or 'bc' per player, in the order they joined. */
	vote(...picks: string[]) {
		picks.forEach((p, i) => p && this.send(this.players[i].id, { type: 'vote', picks: [...p] }));
		this.wait();
		return this;
	}
	guess = (id: string, text: string) => {
		this.send(id, { type: 'guess', text });
		this.wait();
		return this;
	};
	view = (id: string) => viewFor(this.room, this.players, this.subs, { player: id }, this.now);
}
/** These players say whether c's guess counts. */
const say = (t: Table, ids: string, same: boolean) => {
	for (const player of ids) t.send(player, { type: 'vote', id: 'c', same });
	t.wait();
	return t;
};
const start = (size: number, wolves: string, settings?: Partial<WolfSettings>) =>
	new Table(size, wolves, settings).host('start');

describe('who is out', () => {
	const out = (votes: string, places: number) => whoIsOut([...votes], places).join('');
	it('is whoever has the most votes, unless they are level', () => {
		expect(out('bbc', 1)).toBe('b');
		expect(out('bbcc', 1)).toBe('');
		expect(out('', 1)).toBe('');
	});
	it('keeps in anyone level with the next person down', () => {
		expect(out('bbbccd', 2)).toBe('bc');
		expect(out('bbbccdd', 2)).toBe('b');
		expect(out('bbccdd', 2)).toBe('');
		expect(out('bb', 2)).toBe('b');
	});
});

describe('winning the game', () => {
	/** One round where c, the wolf, is caught and guesses wrong: 2 points for every sheep. */
	const caught = (t: Table) => {
		t.room.state.wolfRuns = {}; // so c can be the wolf every time
		return t.toVote().vote('c', 'c', 'a', 'c').guess('c', 'Bucket').host('closeVote');
	};
	it('takes 8 points, so at least 4 rounds, and people level at the top share it', () => {
		const t = start(4, 'c');
		for (const round of [1, 2, 3]) {
			caught(t);
			expect([t.game.round, t.view('a').wolf!.won]).toEqual([round, false]);
			t.host('next');
			expect(t.phase).toBe('word');
		}
		caught(t);
		expect(t.scores).toEqual({ a: 8, b: 8, c: 0, d: 8 });
		expect([t.phase, t.view('c').wolf!.won, t.view('c').wolf!.end]).toEqual(['result', true, null]);
		t.host('next');
		expect(t.phase).toBe('over');
		const end = { winners: ['a', 'b', 'd'].map((id) => ({ id, name: `Name-${id}` })), rounds: 4 };
		expect(t.view('c').wolf!.end).toEqual(end);
		const tv = viewFor(t.room, t.players, t.subs, 'tv', t.now);
		expect(scenesOf(tv)[0]).toMatchObject({ kicker: 'Game over after 4 rounds', title: 'Name-a, Name-b and Name-d win!' });
		expect(t.room.state.tally!.a.wins).toBe(1);
		expect(t.host('next').host('skip').phase).toBe('over');
		t.host('again');
		expect([t.phase, t.scores, t.room.state.wolf]).toEqual(['lobby', {}, null]);
	});
	it('goes to whoever has the most', () => {
		const t = start(4, 'c', { goal: 4 });
		caught(t).host('next');
		// c gets away, which leaves everyone level. Then d gets away too.
		t.toVote().vote('b', 'a', 'a', 'a');
		t.wolves = 'd';
		t.host('next');
		expect(t.scores).toEqual({ a: 2, b: 2, c: 2, d: 2 });
		t.toVote().vote('b', 'a', 'a', 'a').host('next');
		expect([t.phase, t.game.end!.winners.map((w) => w.id)]).toEqual(['over', ['d']]);
	});
	it('never happens with it off, or in person without a score', () => {
		for (const settings of [{ goal: 0 }, { goal: undefined }]) {
			const t = start(4, 'c', settings);
			for (let i = 0; i < 6; i++) caught(t).host('next');
			expect([t.phase, t.scores.a]).toEqual(['word', 12]);
		}
		expect(wolfGoal({ ...defaultWolf(), mode: 'live', keepScore: false })).toBe(0);
		expect(wolfGoal({ ...defaultWolf(), mode: 'live' })).toBe(8);
	});
});

describe('points', () => {
	const points = (wolves: string, caught: string, right = '', redemption = true) =>
		Object.values(
			pointsFor({ playing: [...'abcde'], wolves: [...wolves], caught: [...caught], right: [...right], redemption })
		).join('');
	it('with one wolf', () => {
		expect(points('b', 'b')).toBe('20222');
		expect(points('b', 'b', 'b')).toBe('11111');
		expect(points('b', '')).toBe('02000');
	});
	it('with several wolves', () => {
		expect(points('bc', 'bc')).toBe('40044');
		expect(points('bc', 'b')).toBe('20222');
		expect(points('bc', 'bc', 'c')).toBe('30133');
		expect(points('bc', 'bc', 'bc')).toBe('21122');
	});
	it('without redemption, only the vote counts', () => {
		expect(points('b', 'b', '', false)).toBe('10111');
		expect(points('b', '', '', false)).toBe('02000');
		expect(points('bc', 'b', '', false)).toBe('10211');
	});
});

describe('who is the wolf', () => {
	it('is never the same person 3 times in a row, skipped words and a new game included', () => {
		const t = start(5, 'c');
		expect(t.host('skip').game.wolves).toEqual(['c']);
		expect(t.host('skip').game.wolves).not.toContain('c');
		expect(t.host('skip').game.wolves).toEqual(['c']);
		t.host('end').host('start');
		expect(t.game.wolves).toEqual(['c']);
		expect(t.host('skip').game.wolves).not.toContain('c');
	});
	it('goes to someone else for each of several wolves, and to anyone if nobody else is left', () => {
		const t = start(10, 'bc').host('skip');
		expect([...t.game.wolves].sort()).toEqual(['b', 'c']);
		t.host('skip');
		expect(t.game.wolves).toHaveLength(2);
		expect(t.game.wolves.filter((id) => 'bc'.includes(id))).toEqual([]);
		t.room.state.wolfRuns = Object.fromEntries([...'abcdefghij'].map((id) => [id, 2]));
		expect([...t.host('skip').game.wolves].sort()).toEqual(['b', 'c']);
	});
});

describe('an online round', () => {
	it('starts the next clue round by itself after 10 seconds, and then the talk', () => {
		const t = start(4, 'c').ready().clues();
		expect([t.phase, t.room.phaseEndsAt]).toEqual(['said', t.now + 10_000]);
		t.wait(10_000);
		expect(t.phase).toBe('said');
		t.wait(600);
		expect([t.phase, t.game.clueRound, t.game.speaker]).toEqual(['clue', 2, 'a']);
		t.clues('more');
		expect([t.phase, t.room.phaseEndsAt]).toEqual(['said', t.now + 10_000]);
		t.wait(10_600);
		expect([t.phase, t.room.phaseEndsAt]).toEqual(['talk', t.now + 60_000]);
	});
	it('uses the time the host picked, goes to the vote without a talk, and waits with it off', () => {
		const t = start(4, 'c', { rounds: 1, breakTime: 30, talkTime: 0 }).ready().clues();
		expect(t.room.phaseEndsAt).toBe(t.now + 30_000);
		t.wait(30_600);
		expect(t.phase).toBe('vote');
		const off = start(4, 'c', { breakTime: 0 }).ready().clues();
		expect([off.phase, off.room.phaseEndsAt]).toEqual(['said', null]);
		off.wait(39_000);
		expect(off.phase).toBe('said');
		expect(off.host('goOn').game.clueRound).toBe(2);
	});
	it('lists new settings after the round and on the next word, without a message', () => {
		const set = (changes: object) => ({ type: 'settings', changes }) as const;
		const news = (t: Table, id = 'b') => t.view(id).wolf!.news;
		const t = start(4, 'c').ready();
		t.host(set({ goal: 6, mode: 'live' }));
		expect([t.phase, news(t)]).toEqual(['clue', []]);
		t.clues().toVote().vote('b', 'a', 'a', 'a');
		expect([t.phase, news(t), news(t, 'a')]).toEqual(['result', ['Points to win: 6'], ['Points to win: 6']]);
		t.host(set({ rounds: 3 }));
		const both = ['Clue rounds: 3', 'Points to win: 6'];
		expect(news(t)).toEqual(both);
		t.host('next');
		expect([t.phase, news(t)]).toEqual(['word', both]);
		t.host('skip'); // maybe nobody had read it yet
		expect([t.phase, news(t)]).toEqual(['word', both]);
		t.ready();
		expect(news(t)).toEqual([]);
		t.host('skip');
		expect([t.phase, news(t)]).toEqual(['word', []]);
		expect(t.room.state.notices).toEqual([]);
	});
	it('ends a game on the old points to win, and uses new ones from the next word', () => {
		const t = start(4, 'c').ready().host({ type: 'settings', changes: { goal: 4 } });
		t.clues().toVote().vote('b', 'a', 'a', 'a');
		t.room.state.scores = { a: 5, b: 0, c: 2, d: 0 };
		expect(t.view('a').wolf!.won).toBe(false);
		t.host('next');
		expect([t.phase, t.room.state.settings]).toMatchObject(['word', { goal: 4 }]);
	});
	it('plays through: clues in turn, talk, vote, a wrong guess and points', () => {
		const t = start(4, 'c');
		expect([t.phase, t.room.phaseEndsAt]).toEqual(['word', null]);
		t.ready();
		expect([t.phase, t.game.speaker, t.room.phaseEndsAt]).toEqual(['clue', 'a', t.now + 30_000]);
		expect(t.send('b', { type: 'clue', text: 'early' })).toBeNull();
		t.clues();
		expect(t.phase).toBe('said');
		t.host('goOn');
		expect([t.game.clueRound, t.game.speaker]).toEqual([2, 'a']);
		t.clues('more').host('goOn');
		expect([t.phase, t.room.phaseEndsAt]).toEqual(['talk', t.now + 60_000]);
		expect(t.game.clues.d).toEqual(['clued1', 'mored2']);
		t.send('b', { type: 'say', text: 'Hmm, c?' });
		expect(t.view('d').wolf!.chat).toMatchObject([{ player: 'b', text: 'Hmm, c?' }]);
		expect(t.wait(60_600)).toBe(true);
		expect(t.phase).toBe('vote');
		t.vote('c', 'c', 'a', 'c');
		expect([t.phase, t.game.caught, t.room.phaseEndsAt]).toEqual(['guess', ['c'], t.now + 30_000]);
		expect(t.send('a', { type: 'guess', text: WORD })).toBeNull();
		t.guess('c', 'Bucket');
		say(t, 'abd', false);
		expect(t.phase).toBe('result');
		expect(t.scores).toEqual({ a: 2, b: 2, c: 0, d: 2 });
		t.host('next');
		expect([t.phase, t.game.round, t.game.playing.join('')]).toEqual(['word', 2, 'bcda']);
	});
	it('counts a right guess by its letters only', () => {
		const t = start(4, 'c').toVote().vote('c', 'c', 'a', 'c').guess('c', '  zand-CASTLE! ');
		expect(t.scores).toEqual({ a: 1, b: 1, c: 1, d: 1 });
	});
	it.each(['Bucket', 'Zandcastel', '🏰'])('lets the room decide on "%s", whatever it is', (guess) => {
		const t = start(4, 'c').toVote().vote('c', 'c', 'a', 'c').guess('c', guess);
		expect([t.phase, t.view('a').wolf!.checking!.guesses[0].text]).toEqual(['check', guess]);
		say(t, 'abd', true);
		expect([t.phase, t.game.right, t.scores.c]).toEqual(['result', ['c'], 1]);
	});
	it('has nothing to vote on when the wolf runs out of time', () => {
		const t = start(4, 'c').toVote().vote('c', 'c', 'a', 'c');
		t.wait(32_000);
		expect([t.phase, t.game.close, t.scores.a]).toEqual(['result', [], 2]);
	});
	const typo = (size = 5) => {
		const t = start(size, 'c').toVote();
		return t.vote(...t.players.map((p) => (p.id === 'c' ? 'a' : 'c'))).guess('c', 'Zandcastel');
	};
	it('lets the room vote on a typo, which counts once 3 in 4 agree', () => {
		const t = typo();
		expect([t.phase, t.room.phaseEndsAt]).toEqual(['check', t.now + 10_000]);
		expect(t.send('c', { type: 'vote', id: 'c', same: true })).toBeNull();
		expect(t.send('a', { type: 'vote', id: 'b', same: true })).toBeNull();
		say(t, 'ab', true);
		expect(t.view('a').wolf!.checking).toEqual({
			word: WORD, paused: null, guesses: [{ id: 'c', text: 'Zandcastel', yes: 2, no: 0, mine: true }]
		});
		say(t, 'd', true);
		expect([t.phase, t.game.right]).toEqual(['result', ['c']]);
		expect(t.scores).toEqual({ a: 1, b: 1, c: 1, d: 1, e: 1 });
	});
	it('turns a typo down on a tie, or with no votes', () => {
		const t = say(say(typo(), 'ab', true), 'de', false);
		expect(t.phase).toBe('check');
		t.wait(10_600);
		expect([t.phase, t.scores.a, t.scores.c]).toEqual(['result', 2, 0]);
		const quiet = typo();
		quiet.wait(10_600);
		expect([quiet.phase, quiet.scores.c]).toEqual(['result', 0]);
	});
	it('lets the host pause that vote, carry on and close it', () => {
		const t = typo();
		t.wait(4000);
		t.host('pause');
		say(t, 'abde', true);
		expect(t.wait(5000)).toBe(false);
		expect([t.phase, t.room.phaseEndsAt, t.view('b').wolf!.checking!.paused]).toEqual(['check', null, { left: 6000 }]);
		say(t, 'ab', false);
		t.host('resume');
		expect(t.room.phaseEndsAt).toBe(t.now + 6000);
		say(t, 'a', true);
		t.host('closeVote');
		expect([t.phase, t.scores.c]).toEqual(['result', 1]);
	});
	it('ends at the vote when redemption is off', () => {
		const t = start(4, 'c', { redemption: false }).toVote().vote('c', 'c', 'a', 'c');
		expect([t.phase, t.game.caught]).toEqual(['result', ['c']]);
		expect(t.scores).toEqual({ a: 1, b: 1, c: 0, d: 1 });
		expect(t.view('c').wolf).toMatchObject({ redemption: false, guessing: null, result: { guesses: {} } });
	});
	it('skips the guess when the vote is level, and the wolf gets away', () => {
		const t = start(4, 'c').toVote().vote('c', 'c', 'a', 'a');
		expect([t.phase, t.game.out, t.scores.c]).toEqual(['result', [], 2]);
	});
	it('lets several caught wolves guess, and waits for them all', () => {
		const t = start(10, 'bc').toVote().vote('bc', 'ac', 'ab', 'bc', 'bc', 'bc', 'bc', 'bc', 'bc', 'bc');
		expect(t.game.caught.sort()).toEqual(['b', 'c']);
		t.guess('b', WORD);
		expect(t.phase).toBe('guess');
		t.guess('c', 'nope').host('closeVote');
		expect(t.scores).toEqual({ a: 3, b: 1, c: 0, d: 3, e: 3, f: 3, g: 3, h: 3, i: 3, j: 3 });
	});
	it('tells a wolf who types the exact word, and only for the exact word', () => {
		const t = start(3, 'b').ready();
		expect(t.send('a', { type: 'clue', text: 'My zand castle!' })).toEqual({ error: "You can't use the secret word." });
		t.send('a', { type: 'clue', text: 'Warm' });
		t.wait();
		expect(t.send('b', { type: 'clue', text: ` ${WORD.toUpperCase()}! ` })).toMatchObject({ error: expect.stringMatching("That's the secret word!") });
		expect([t.phase, t.game.speaker]).toEqual(['clue', 'b']);
		// Nearly right gets no help, or a wolf could feel their way to it.
		expect(t.send('b', { type: 'clue', text: `the ${WORD}s` })).toMatchObject({ item: 'clue' });
	});
	it('stops anyone repeating a word, wolves and your own earlier clues included', () => {
		const t = start(3, 'b').ready();
		t.send('a', { type: 'clue', text: 'Warm waves' });
		t.wait();
		const no = (word: string) => ({ error: `"${word}" has already been said. Try another word.` });
		expect(t.send('b', { type: 'clue', text: 'a big WAVE!' })).toEqual(no('WAVE'));
		expect(t.send('b', { type: 'clue', text: 'Salty' })).toMatchObject({ value: 'Salty' });
		t.wait();
		t.clues().host('goOn');
		expect(t.game.speaker).toBe('a');
		expect(t.send('a', { type: 'clue', text: 'warm' })).toEqual(no('warm'));
	});
	it.each([
		['the sea', 'the sky', null],
		["don't", 'dont', 'dont'],
		['Café', 'cafe', 'cafe'],
		['flip-flops', 'flop', 'flop'],
		['glass', 'glasses', null],
		['sun', 'sunny', null],
		['not you', 'Not you!', 'Not you!'],
		['not you', 'not me', null],
		['🌊', '🌊', '🌊'],
		['🌊', '🔥', null],
		['1 2', '2', '2'],
		['x', '  ', null]
	])('after "%s", "%s" repeats %s', (before, now, word) => {
		expect(alreadySaid(now, { a: [null, before], b: [] })).toEqual(word && { word, by: 'a' });
	});
	it('gives no clue to someone who runs out of time', () => {
		const t = start(3, 'b').ready();
		expect(t.wait(31_900)).toBe(false);
		expect(t.wait(100)).toBe(true);
		expect([t.game.clues.a, t.game.speaker]).toEqual([[null], 'b']);
	});
	it('counts whatever is picked at zero, and only then', () => {
		const t = start(10, 'bc').toVote();
		t.vote('bc', 'a', 'a', 'bc', 'bc', 'bc', 'bc', 'bc', 'bc', 'bc');
		expect(t.phase).toBe('vote');
		expect(t.view('a').wolf!.voting!.voted.join('')).toBe('adefghij');
		t.wait(62_000);
		expect(t.game.votes.b).toEqual(['a']);
		expect(t.phase).toBe('guess');
	});
	it('refuses votes for yourself, for strangers, or for too many', () => {
		const t = start(4, 'c').toVote();
		for (const picks of [['a'], ['zz'], ['b', 'c'], [], 'b', [{}]])
			expect(t.send('a', { type: 'vote', picks })).toHaveProperty('error');
		t.send('a', { type: 'vote', picks: ['b'] });
		expect(t.send('a', { type: 'vote', picks: ['c'] })).toBeNull();
	});
	it('skips the talk when its timer is off', () => {
		const t = start(3, 'b', { talkTime: 0, rounds: 1 }).ready().clues().host('goOn');
		expect(t.phase).toBe('vote');
	});
	it('starts late joiners level with last place, from the next word', () => {
		const t = start(4, 'c').toVote();
		t.players.push({ ...t.find('a'), id: 'z', name: 'Late', joinedAt: 99 });
		expect(t.view('z').wolf!.card).toBeNull();
		t.vote('c', 'c', 'a', 'c').guess('c', 'x').host('closeVote').host('next');
		expect(t.scores.z).toBe(0);
		expect(t.game.playing).toContain('z');
	});
	it('goes back to the lobby when the host ends it', () => {
		const t = start(3, 'b').ready().host('end');
		expect([t.phase, t.game, t.scores]).toEqual(['lobby', null, {}]);
	});
});

describe('dropping out online', () => {
	it('times a dropped wolf out, and they can still be caught', () => {
		const t = start(4, 'c', { rounds: 1, talkTime: 0 }).ready();
		t.send('a', { type: 'clue', text: 'x' });
		t.wait();
		t.send('b', { type: 'clue', text: 'y' });
		t.wait();
		t.wait(31_000, 'c');
		expect(t.game.speaker).toBe('c');
		t.wait(1_000, 'c');
		expect([t.game.clues.c, t.game.speaker]).toEqual([[null], 'd']);
		t.send('d', { type: 'clue', text: 'z' });
		t.wait(0, 'c');
		t.host('goOn');
		for (const id of 'abd') t.send(id, { type: 'vote', picks: ['c'] });
		expect(t.wait(1000, 'c')).toBe(false);
		t.wait(61_000, 'c');
		expect(t.phase).toBe('guess');
		t.wait(32_000, 'c');
		expect([t.phase, t.game.guesses.c, t.scores.a]).toEqual(['result', null, 2]);
		t.host('next');
		expect(t.game.playing).not.toContain('c');
		expect(t.scores.c).toBe(0);
	});
	it('does not wait for them when the timer is off', () => {
		const t = start(4, 'c', { clueTime: 0, voteTime: 0, rounds: 1, talkTime: 0 }).ready();
		expect(t.wait(600_000)).toBe(false);
		expect(t.wait(41_000, 'a')).toBe(true);
		expect(t.game.speaker).toBe('b');
	});
	it('does not wait for them to be ready', () => {
		const t = start(4, 'c');
		for (const id of 'abc') t.send(id, { type: 'ready' });
		expect(t.wait()).toBe(false);
		expect(t.wait(41_000, 'd')).toBe(true);
		expect(t.phase).toBe('clue');
	});
	it('passes straight over a sheep who left, and nobody can vote for them', () => {
		const t = start(5, 'c').ready();
		t.find('a').leftAt = t.now;
		t.wait(); // a was the host, so that passes on first
		t.wait();
		expect(t.game.speaker).toBe('b');
		t.clues();
		while (t.phase === 'said') t.host('goOn').clues();
		t.wait(61_000);
		expect(t.send('b', { type: 'vote', picks: ['a'] })).toHaveProperty('error');
	});
	it.each(['leaves', 'is removed'])('deals a new word when a wolf %s, and nobody scores', (how) => {
		const t = start(5, 'c').ready();
		if (how === 'leaves') t.find('c').leftAt = t.now;
		else t.host({ type: 'remove', player: 'c' });
		t.wolves = 'd';
		expect(t.wait()).toBe(true);
		expect(t.phase).toBe('word');
		expect(t.game.word).not.toBe(WORD);
		expect([t.game.round, t.game.playing.join(''), t.game.wolves]).toEqual([1, 'abde', ['d']]);
		expect(Object.values(t.scores).every((s) => s === 0)).toBe(true);
	});
	it('counts a caught wolf who leaves as a wrong guess', () => {
		const t = start(5, 'c').toVote().vote('c', 'c', 'a', 'c', 'c');
		t.find('c').leftAt = t.now;
		t.wait();
		expect([t.phase, t.scores.a]).toEqual(['result', 2]);
	});
	it.each(['leaves', 'is removed'])('deals again with fewer wolves when a sheep %s and there are too many', (how) => {
		const t = start(10, 'bc').ready();
		expect(t.game.wolves).toHaveLength(2);
		t.clues();
		if (how === 'leaves') t.find('j').leftAt = t.now;
		else t.host({ type: 'remove', player: 'j' });
		t.wait();
		expect([t.phase, t.game.wolves, t.game.round]).toEqual(['word', ['b'], 1]);
		expect(t.game.word).not.toBe(WORD);
		expect(t.room.state.notices.at(-1)!.text).toBe('There were too many wolves for 9 players, so everyone gets a new word');
		// What the host picked is kept, for when there are enough players again.
		expect(t.room.state.settings).toMatchObject({ wolves: 2 });
		expect(t.wait()).toBe(false);
	});
	it('carries on when a sheep leaves and there are still enough', () => {
		const t = start(11, 'bc').ready();
		t.find('k').leftAt = t.now;
		t.wait();
		expect([t.phase, t.game.word, t.view('a').wolf!.gone]).toEqual(['clue', WORD, ['k']]);
	});
	it('never deals more than 1 wolf for every 5 players', () => {
		for (const [size, most] of [[3, 1], [5, 1], [9, 1], [10, 2], [14, 2], [20, 4]])
			for (const mode of ['online', 'live'] as const)
				expect(start(size, 'bcde', { mode }).game.wolves).toHaveLength(most);
	});
	it('counts only who is connected when it deals the next word', () => {
		const t = start(10, 'bc').toVote().vote('bc', 'ac', 'ab', 'bc', 'bc', 'bc', 'bc', 'bc', 'bc', 'bc').guess('b', 'x').guess('c', 'x').host('closeVote');
		t.wait(41_000, 'j');
		t.host('next');
		expect([t.phase, t.game.wolves]).toEqual(['word', ['b']]);
	});
});

describe('the chat after the vote', () => {
	const hi = { type: 'say', text: 'I knew it' };
	const chat = (t: Table, id: string) => t.view(id).wolf!.chat?.map((m) => m.text) ?? null;
	it('is open while a caught wolf guesses, but not to any wolf', () => {
		const t = start(10, 'bc').toVote();
		expect(t.send('a', hi)).toBeNull();
		t.vote('bc', 'ac', 'ab', 'bc', 'bc', 'bc', 'bc', 'bc', 'bc', 'bc');
		expect(t.phase).toBe('guess');
		expect(t.send('a', { type: 'say', text: `It was ${WORD}` })).toMatchObject({ item: 'say' });
		expect(t.send('b', hi)).toBeNull();
		expect([chat(t, 'd'), chat(t, 'b'), chat(t, 'c')]).toEqual([[`It was ${WORD}`], null, null]);
		expect(viewFor(t.room, t.players, t.subs, 'tv', t.now).wolf!.chat).toBeNull();
		t.guess('b', 'x');
		expect(t.phase).toBe('guess');
		// b could still pass the word on to c.
		expect([t.send('b', hi), chat(t, 'b'), chat(t, 'c')]).toEqual([null, null, null]);
	});
	it('is open to everyone once the round is over, latecomers too', () => {
		const t = start(4, 'c').toVote();
		t.players.push({ ...t.find('a'), id: 'z', name: 'Late', joinedAt: 99 });
		t.vote('b', 'a', 'a', 'c');
		// z isn't in this round, so nobody waits for them.
		expect(t.phase).toBe('result');
		for (const id of 'acz') expect(t.send(id, hi)).toMatchObject({ item: 'say' });
		expect(chat(t, 'z')).toHaveLength(3);
	});
	it('stays shut in person', () => {
		const t = start(4, 'c', { mode: 'live', rounds: 1 }).host('goOn').host('goOn').host('showWord');
		expect(t.phase).toBe('result');
		expect([t.send('a', hi), chat(t, 'a')]).toEqual([null, null]);
	});
});

describe('the TV', () => {
	it('shows every clue so far, and marks a missed turn', () => {
		const t = start(4, 'c').ready();
		const rows = () => scenesOf(viewFor(t.room, t.players, t.subs, 'tv', t.now)).flatMap((s) => s.rows);
		t.send('a', { type: 'clue', text: 'first' });
		t.wait();
		t.wait(32_000); // b runs out of time
		t.clues().host('goOn');
		expect(rows().map((r) => r.clues)).toEqual([['first'], [null], ['cluec1'], ['clued1']]);
		t.clues().host('goOn');
		for (const then of ['toVote', null] as const) {
			expect(rows().map((r) => r.clues!.length)).toEqual([2, 2, 2, 2]);
			if (then) t.host(then);
		}
		t.vote('c', 'c', 'a', 'c');
		expect(rows()[0].clues).toEqual(['first', 'cluea2']);
		t.guess('c', 'x').host('closeVote');
		expect(rows().filter((r) => r.clues)).toHaveLength(4);
	});
});

describe('in person', () => {
	const live = (size: number, wolves: string, settings: Partial<WolfSettings> = {}) =>
		start(size, wolves, { mode: 'live', rounds: 2, ...settings });
	const count = (t: Table, votes: string) => {
		for (const player of votes) t.host({ type: 'addVote', player });
		return t;
	};
	const toPoint = (t: Table) => t.host('goOn').host('goOn');

	it('is run by the host from start to finish', () => {
		const t = live(4, 'c');
		expect([t.phase, t.room.phaseEndsAt, t.game.clueRound]).toEqual(['spoken', null, 1]);
		t.host('goOn');
		expect([t.phase, t.game.clueRound]).toEqual(['spoken', 2]);
		t.host('goOn');
		expect(t.phase).toBe('point');
		count(t, 'ccba').host('undoVote');
		expect(t.view('d').wolf!.counts).toEqual({ by: { a: 0, b: 1, c: 2, d: 0 }, total: 3, most: 4 });
		t.host('goOn');
		expect([t.phase, t.game.caught]).toEqual(['reveal', ['c']]);
		t.host('showWord');
		expect([t.phase, t.scores]).toEqual(['result', { a: 2, b: 2, c: 0, d: 2 }]);
		t.host('next');
		expect([t.phase, t.game.round]).toEqual(['spoken', 2]);
	});
	it('stops at one vote each per wolf, and at everyone but themselves', () => {
		const t = toPoint(live(4, 'c'));
		count(t, 'cccc');
		expect(t.error).toMatch('the most they can get');
		expect(t.game.spoken).toHaveLength(3);
		count(t, 'ab');
		expect(t.error).toBe('Every vote is in.');
		expect(t.game.spoken).toHaveLength(4);
	});
	it('gives points to a caught wolf the host marks as right', () => {
		const t = count(toPoint(live(4, 'c')), 'ccb').host('goOn');
		t.host({ type: 'gotIt', player: 'a', on: true });
		expect(t.game.right).toEqual([]);
		t.host({ type: 'gotIt', player: 'c', on: true }).host('showWord');
		expect(t.scores).toEqual({ a: 1, b: 1, c: 1, d: 1 });
	});
	it('has no guess to mark when redemption is off', () => {
		const t = count(toPoint(live(4, 'c', { redemption: false })), 'ccb').host('goOn');
		t.host({ type: 'gotIt', player: 'c', on: true }).host('showWord');
		expect(t.scores).toEqual({ a: 1, b: 1, c: 0, d: 1 });
	});
	it('scores nothing without votes, or with scoring off', () => {
		expect(toPoint(live(4, 'c')).host('goOn').host('showWord').scores.c).toBe(0);
		const off = count(toPoint(live(4, 'c', { keepScore: false })), 'cc').host('goOn').host('showWord');
		expect(Object.values(off.scores)).toEqual([0, 0, 0, 0]);
	});
	it('hides the word on every phone, whoever is looking', () => {
		const t = live(4, 'c').host('hide');
		for (const id of 'abcd') expect(t.view(id).wolf).toMatchObject({ card: null, hidden: true });
		expect(JSON.stringify(t.view('a'))).not.toContain(WORD);
		expect(t.host('show').view('a').wolf!.card).toMatchObject({ role: 'sheep', word: WORD });
	});
	it('is never disturbed by locked phones', () => {
		const t = live(5, 'c');
		expect(t.wait(280_000, 'bcde')).toBe(false);
		toPoint(t).host('goOn').host('showWord').host('next');
		expect(t.error).toBe('');
		expect(t.game.playing).toHaveLength(5);
	});
});

describe('moving to the other game', () => {
	it('keeps the code, players and host, and starts afresh both ways', () => {
		const t = start(4, 'c').ready();
		const { code } = t.room;
		t.host('switch');
		expect(t.room).toMatchObject({ code, game: 'sheeple', phaseEndsAt: null });
		expect(t.room.state).toMatchObject({ phase: 'lobby', hostId: 'a', scores: {}, wolf: null, settings: { goal: 8, mode: 'online' } });
		expect(t.view('d')).toMatchObject({ movedFrom: 'wolf', players: [{}, {}, {}, {}] });
		expect(t.room.state.usedThere).toEqual([1]);
		t.host('switch');
		expect(t.room.game).toBe('wolf');
		expect(t.room.state).toMatchObject({ used: [1], settings: { wolves: 1 } });
		t.host('start');
		expect([t.phase, t.view('a').movedFrom]).toEqual(['word', null]);
		expect(t.room.state.movedFrom).toBeNull();
	});
	it('works with too few players, who wait in the lobby for more', () => {
		const t = start(3, 'c').host('switch');
		expect([t.error, t.room.game, t.phase]).toEqual(['', 'sheeple', 'lobby']);
		t.wait(1000);
		expect(t.room.game).toBe('sheeple');
		t.host('start');
		expect([t.error, t.phase]).toEqual(['Sheeple needs at least 4 players.', 'lobby']);
	});
	it('gives every word its own number, so old notes stay gone', () => {
		const t = start(3, 'b');
		const { deal } = t.game;
		t.host('end').host('start');
		expect(t.game.deal).toBeGreaterThan(deal);
	});
});

describe('secrets', () => {
	const GIVEN = /Given[a-i]/;
	/** Checks every screen in the room, and one that only watches, against section 7 of the plan. */
	function check(t: Table) {
		const { phase, game } = t;
		const tv = viewFor(t.room, t.players, t.subs, 'tv', t.now);
		const shown = JSON.stringify(scenesOf(tv));
		expect(scenesOf(tv).length, phase).toBeGreaterThan(0);
		expect(shown, phase).not.toContain('undefined');
		// The word is out once every guess is in.
		const out = phase === 'check' || phase === 'result';
		if (!out) expect(shown, phase).not.toContain(WORD);
		if (!['guess', 'check', 'reveal', 'result'].includes(phase)) expect(shown, phase).not.toMatch(/wolf!|wolves!|caught/i);
		// Phones in one room can be heard, so they may only differ over whose turn it is.
		const before = { ...tv, phaseId: tv.phaseId - 1 };
		const cues = t.players.map((p) => cueFor(before, t.view(p.id)));
		if (phase !== 'clue') expect(new Set(cues).size, phase).toBe(1);
		else expect(cues.filter(Boolean), phase).toEqual(['turn']);
		const seen = [...t.players.map((p) => ({ id: p.id, view: t.view(p.id) })), { id: '', view: tv }];
		for (const { id, view } of seen) {
			const text = JSON.stringify(view);
			const where = `${phase}, seen by ${id || 'the TV'}`;
			const wolf = game.wolves.includes(id);
			const sheep = !!id && !wolf;
			expect(text, where).not.toContain('device-');
			if (!out && !sheep) expect(text, where).not.toContain(WORD);
			// What the wolves were told comes out with the word, at the end.
			const told = phase === 'result';
			if (!sheep && !((wolf || told) && ['category', 'both'].includes(game.sees))) expect(text, where).not.toContain(CATEGORY);
			const given = text.match(new RegExp(GIVEN, 'g')) ?? [];
			if (told) expect(new Set(given), where).toEqual(new Set(Object.values(game.given)));
			else expect(given, where).toEqual(wolf && ['hint', 'both'].includes(game.sees) ? [game.given[id]] : []);

			const w = view.wolf!;
			const ended = phase === 'reveal' || phase === 'result';
			if (!ended) {
				expect([w.reveal, w.result], where).toEqual([null, null]);
				// Not even the word "wolf" on the wrong card.
				expect(w.card?.role ?? null, where).toBe(!id ? null : wolf ? 'wolf' : 'sheep');
				if (w.card?.role === 'wolf')
					expect(w.card.others, where).toEqual(game.know ? game.wolves.filter((x) => x !== id) : undefined);
			}
			if (phase === 'reveal') expect(w.result, where).toBeNull();
			if (phase === 'vote') {
				const mine = t.subs.find((s) => s.player === id)?.value as { picks: string[] } | undefined;
				expect(w.voting, where).toEqual({ voted: expect.any(Array), mine: mine?.picks ?? null });
			}
			if (phase === 'guess') {
				expect(w.guessing!.caught, where).toEqual(game.caught);
				if (id !== 'b') expect(text, where).not.toContain('my guess');
			}
		}
	}
	const cases = SEES.flatMap((sees) =>
		[true, false].map((wolvesKnow) => ({ sees, wolvesKnow }))
	);
	it.each(cases)('stay secret online: $sees, wolves know each other: $wolvesKnow', (settings) => {
		const t = start(15, 'bce', { rounds: 1, ...settings });
		check(t);
		t.ready();
		check(t);
		t.clues();
		check(t);
		t.host('goOn');
		t.send('b', { type: 'say', text: 'hello' });
		check(t);
		t.host('toVote');
		t.vote('bcd', 'acd', 'abd');
		check(t);
		t.vote('', '', '', 'bca', 'bcd', 'bca', 'bca', 'bca', 'bca', 'bca', 'bca', 'bca', 'bca', 'bca', 'bca');
		expect([t.phase, t.game.caught.length]).toEqual(['guess', 2]);
		t.send('d', { type: 'say', text: `It was ${WORD}` });
		check(t);
		t.guess('b', 'my guess');
		check(t);
		t.guess('c', 'Zandcastel');
		expect(t.phase).toBe('check');
		check(t);
		t.host('closeVote');
		expect(t.phase).toBe('result');
		check(t);
	});
	it.each(cases)('stay secret in person: $sees, wolves know each other: $wolvesKnow', (settings) => {
		const t = start(10, 'bc', { rounds: 1, mode: 'live', ...settings });
		check(t);
		t.host('goOn');
		for (const player of 'bbbc') t.host({ type: 'addVote', player });
		check(t);
		t.host('goOn');
		expect(t.phase).toBe('reveal');
		check(t);
		expect(t.view('d').wolf!.reveal!.wolves).toEqual(['b', 'c']);
		t.host('showWord');
		check(t);
	});
});

describe('sounds', () => {
	/** What everyone hears when this happens. */
	const heard = (t: Table, then: () => unknown) => {
		const before = t.players.map((p) => t.view(p.id));
		then();
		const cues = new Set(before.map((v) => cueFor(v, t.view(v.you!))));
		expect(cues.size).toBe(1);
		return [...cues][0];
	};
	const online = (settings = {}) => start(4, 'c', settings).toVote();
	it('cheer for whoever wins online', () => {
		expect(heard(online(), () => 0)).toBeNull();
		const away = online();
		expect(heard(away, () => away.vote('b', 'a', 'a', 'b'))).toBe('away');
		// One of three caught: most of them got away.
		const pack = start(15, 'bce', { redemption: false }).toVote();
		expect(heard(pack, () => pack.vote('bdf', 'adf', 'adb', 'bag', 'bag', 'bag', 'bfa', 'bfa', 'bfa', 'bfa', 'bfa', 'bfa', 'bfa', 'bfa', 'bfa'))).toBe('wolfWins');
		const t = online();
		expect(heard(t, () => t.vote('c', 'c', 'a', 'c'))).toBe('caught');
		expect(heard(t, () => t.guess('c', WORD))).toBe('wolfWins');
		for (const [same, cue] of [[false, 'sheepWin'], [true, 'wolfWins']] as const) {
			const close = online().vote('c', 'c', 'a', 'c');
			expect(heard(close, () => close.guess('c', 'Bucket'))).toBe('start');
			expect(heard(close, () => say(close, 'abd', same))).toBe(cue);
		}
		const plain = online({ redemption: false });
		expect(heard(plain, () => plain.vote('c', 'c', 'a', 'c'))).toBe('sheepWin');
	});
	it('cheer once in person, when it is settled', () => {
		const shown = (votes: string, settings = {}, right = false) => {
			const t = start(4, 'c', { mode: 'live', rounds: 1, ...settings }).host('goOn');
			for (const player of votes) t.host({ type: 'addVote', player });
			const first = heard(t, () => t.host('goOn'));
			if (right) t.host({ type: 'gotIt', player: 'c', on: true });
			return [first, heard(t, () => t.host('showWord'))];
		};
		expect(shown('ccb')).toEqual(['caught', 'sheepWin']);
		expect(shown('ccb', {}, true)).toEqual(['caught', 'wolfWins']);
		expect(shown('bba')).toEqual(['away', 'start']);
		expect(shown('ccb', { redemption: false })).toEqual(['sheepWin', 'start']);
		expect(shown('')).toEqual(['end', 'start']);
	});
});

describe('what the wolves were told', () => {
	const lines = (told: NonNullable<WolfView['result']>['told'], wolfCount = 1) =>
		toldLines({ result: { told }, wolfCount } as WolfView, (id) => (id === 'a' ? 'You' : 'Ben'));
	it('is the category, a hint each, or nothing', () => {
		expect(lines({ category: 'Beauty and style' })).toEqual(['The wolf was told: Beauty and style']);
		expect(lines({ category: 'Fruit' }, 2)).toEqual(['The wolves were told: Fruit']);
		expect(lines({ hints: { a: 'Comb', b: 'Beads' } })).toEqual(['Your hint was: Comb', "Ben's hint was: Beads"]);
		expect(lines({ category: 'Fruit', hints: { b: 'Beads' } })).toEqual(['The wolf was told: Fruit', "Ben's hint was: Beads"]);
		expect(lines(null)).toEqual([]);
	});
});

describe('the words', () => {
	it('are 1,000 different ones', () => {
		expect(new Set(WORDS.map(([word]) => letters(word))).size).toBe(1000);
	});
	it('are different in the packs too', () => {
		const all = [...WORDS, ...PACK_WORDS].map(([word]) => letters(word));
		expect(new Set(all).size).toBe(all.length);
	});
	it.each([...WORDS, ...PACK_WORDS])('%s has enough usable, different words, and none gives it away', (word, category, hints) => {
		expect(new Set(hints.map(letters)).size).toBe(hints.length);
		expect(hints.length).toBeGreaterThanOrEqual(9);
		for (const text of [category, ...hints]) {
			expect(givesAway(text, word)).toBe(false);
			expect(givesAway(word, text)).toBe(false);
		}
	});
});
