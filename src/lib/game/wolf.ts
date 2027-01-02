// The rules of Wolf in the Wool, online and in person. Plain TypeScript, like engine.ts.
import { count, countRound } from './awards.ts';
import { messagesIn, readMessage } from './chat.ts';
import { ANSWER_MAX, cleanText } from './names.ts';
import { byJoined, inRoom, isConnected, levelScores, nextInTurn, nowUsed } from './players.ts';
import { mostWolves, startProblem, wolfGoal, wolvesFor, type WolfSettings } from './settings.ts';
import { dueAt, MAJORITY } from './sheeple.ts';
import type {
	HostAction,
	Phase,
	Player,
	Room,
	Step,
	Submission,
	Viewer,
	WolfCard,
	WolfGame,
	WolfView,
	Word
} from './types.ts';

export const wolfCountText = (n: number) => `${n} ${n === 1 ? 'wolf' : 'wolves'}`;
/** What to show in place of a clue nobody gave. */
export const MISSED = 'Missed turn';
export const MISSED_NOTE = '"Missed turn" isn\'t a clue. They ran out of time, or weren\'t there.';
export const GUESS_TIME = 30;
/** Seconds to vote on each guess that looks like a typo. */
export const CHECK_TIME = 10;
/** Seconds before the next clue round starts by itself. */
export const ROUND_BREAK = 10;
/** Nobody is a wolf for more words in a row than this. */
export const MOST_RUNS = 2;

/** Only the letters, for comparing clues and guesses with the word. */
export const letters = (text: string) =>
	text
		.normalize('NFKD')
		.toLowerCase()
		.replace(/[^\p{L}]/gu, '');
export const givesAway = (clue: string, word: string) => letters(clue).includes(letters(word));

/** How many letters must be added, dropped, changed or swapped with the next to turn a into b. */
function editsApart(a: string[], b: string[]): number {
	const rows = [b.map((_, j) => j + 1)];
	rows[0].unshift(0);
	for (let i = 1; i <= a.length; i++) {
		const row = [i];
		for (let j = 1; j <= b.length; j++) {
			const same = a[i - 1] === b[j - 1];
			row[j] = Math.min(rows[i - 1][j] + 1, row[j - 1] + 1, rows[i - 1][j - 1] + (same ? 0 : 1));
			if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
				row[j] = Math.min(row[j], rows[i - 2][j - 2] + 1);
		}
		rows.push(row);
	}
	return rows[a.length][b.length];
}
/** True for a guess that isn't the word, but might be meant as it: a typo, a plural, or extra words. */
export function nearlyRight(guess: string, word: string): boolean {
	const [a, b] = [[...letters(guess)], [...letters(word)]];
	const [short, long] = [Math.min(a.length, b.length), Math.max(a.length, b.length)];
	if (short < 3 || a.join('') === b.join('')) return false;
	if (a.join('').includes(b.join(''))) return true;
	if (b.join('').includes(a.join('')) && short * 2 >= long) return true;
	const most = long < 4 ? 0 : long < 6 ? 1 : long < 9 ? 2 : 3;
	return long - short <= most && editsApart(a, b) <= most;
}

const SMALL = new Set(
	('a an the and or but of in on at to for from with by as up out if than then there is are was were be ' +
		'it its i you he she we they my your this that these those not no very so do does have has had can').split(' ')
);
/** The words in a clue that count, as typed and in a form to compare. */
function wordsIn(clue: string): { typed: string; key: string }[] {
	const words = (clue.replace(/['\u2019]/g, '').match(/[\p{L}\p{M}\p{N}]+/gu) ?? []).map((typed) => {
		const plain = typed.normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g, '');
		return { typed, key: /[^s]s$/.test(plain) && plain.length > 3 ? plain.slice(0, -1) : plain };
	});
	const big = words.filter((w) => !SMALL.has(w.key));
	if (big.length) return big;
	// Nothing but small words or emoji, so compare it whole.
	return [{ typed: clue.trim(), key: words.map((w) => w.key).join(' ') || clue.trim() }];
}
/** The first word of this clue that someone has already used this round, and who said it. */
export function alreadySaid(
	clue: string,
	clues: WolfGame['clues']
): { word: string; by: string } | null {
	if (!clue.trim()) return null;
	const said = new Map<string, string>();
	for (const [id, given] of Object.entries(clues))
		for (const text of given) if (text) for (const { key } of wordsIn(text)) said.set(key, id);
	for (const { typed, key } of wordsIn(clue))
		if (said.has(key)) return { word: typed, by: said.get(key)! };
	return null;
}

// ---- Who is out, and points ----

/** As many people go out as there are wolves. Anyone level with the next person down stays in. */
export function whoIsOut(votes: string[], places: number): string[] {
	const counts = new Map<string, number>();
	for (const id of votes) counts.set(id, (counts.get(id) ?? 0) + 1);
	const order = [...counts].sort((a, b) => b[1] - a[1]);
	const line = order[places]?.[1] ?? 0;
	return order.slice(0, places).flatMap(([id, n]) => (n > line ? [id] : []));
}

const redeems = (game: Pick<WolfGame, 'redemption'>) => game.redemption ?? true;

/**
 * Sheep: 1 for each wolf caught, and with redemption 1 more for each that then guesses wrong.
 * Wolves: 2 for getting away, or 1 for being caught but guessing the word.
 */
export function pointsFor(
	game: Pick<WolfGame, 'playing' | 'wolves' | 'caught' | 'right' | 'redemption'>
): Record<string, number> {
	const { playing, wolves, caught, right } = game;
	const wrong = redeems(game) ? caught.filter((id) => !right.includes(id)) : [];
	const wolf = (id: string) => (!caught.includes(id) ? 2 : right.includes(id) ? 1 : 0);
	return Object.fromEntries(
		playing.map((id) => [id, wolves.includes(id) ? wolf(id) : caught.length + wrong.length])
	);
}

/** What this round adds towards the awards. Nothing if nobody voted. */
function gainsFrom({ playing, wolves, caught, right, votes, spoken }: WolfGame) {
	const cast = [...Object.values(votes).flat(), ...spoken];
	if (!cast.length) return {};
	return Object.fromEntries(
		playing.map((id) => [
			id,
			wolves.includes(id)
				? { away: caught.includes(id) ? 0 : 1, stolen: right.includes(id) ? 1 : 0 }
				: {
						// In person, the host only counts the votes, so nobody knows who cast them.
						sharp: (votes[id] ?? []).filter((v) => wolves.includes(v)).length,
						blamed: cast.filter((v) => v === id).length
					}
		])
	);
}

/** Shows the word and adds the points. */
function toResult(room: Room, players: Player[], game: WolfGame, scored: boolean): Step {
	const { scores } = room.state;
	const plus = scored ? pointsFor(game) : {};
	const added = players
		.filter((p) => plus[p.id])
		.map((p) => [p.id, (scores[p.id] ?? 0) + plus[p.id]] as const);
	const tally = count(room.state.tally, gainsFrom(game));
	const played = countRound(room.state.played, 'wolf', game.round);
	return goTo(
		{ ...room, state: { ...room.state, tally, played, scores: { ...scores, ...Object.fromEntries(added) } } },
		'result',
		{ ...game, plus }
	);
}

/** Everyone level at the top, once they have enough points. Sheep often score together, so a tie is shared. */
function champions({ state }: Room, players: Player[]): Player[] {
	const goal = wolfGoal(state.settings as WolfSettings);
	const here = inRoom(players).sort(byJoined);
	const top = Math.max(0, ...here.map((p) => state.scores[p.id] ?? 0));
	return goal && top >= goal ? here.filter((p) => state.scores[p.id] === top) : [];
}
function toOver(room: Room, winners: Player[]): Step {
	const step = goTo(room, 'over', {
		end: { winners: winners.map(({ id, name }) => ({ id, name })), rounds: room.state.wolf!.round }
	});
	const tally = count(room.state.tally, Object.fromEntries(winners.map((p) => [p.id, { wins: 1 }])));
	return { ...step, state: { ...step.state, tally } };
}

// ---- Moving between phases ----

const goTo = (
	room: Room,
	phase: Phase,
	game: Partial<WolfGame>,
	phaseEndsAt: number | null = null
): Step => ({
	state: { ...room.state, phase, wolf: { ...room.state.wolf!, ...game } },
	phaseId: room.phaseId + 1,
	phaseEndsAt
});
const settingsOf = (room: Room) => room.state.settings as WolfSettings;
const endsAt = (now: number, seconds: number) => (seconds ? now + seconds * 1000 : null);

export function newWord(
	room: Room,
	players: Player[],
	draw: Word,
	now: number,
	kind: 'first' | 'next' | 'skip'
): Step | { error: string } {
	const { state } = room;
	const settings = settingsOf(room);
	const live = settings.mode === 'live';
	const here = inRoom(players).sort(byJoined);
	// Online, people who have dropped sit out until they are back. In person, phones just lock.
	const ready = here.filter((p) => live || isConnected(p, now));
	const error = startProblem('wolf', ready.length);
	if (error) return { error: ready.length < here.length ? `${error} Some players aren't connected.` : error };

	const last = kind === 'first' ? null : (state.wolf ?? null);
	const first = nextInTurn(players, ready, last?.playing[0], kind === 'skip');
	const at = ready.indexOf(first);
	const playing = [...ready.slice(at), ...ready.slice(0, at)].map((p) => p.id);
	// Sheep's turn for anyone who has just been a wolf twice. They only come up if nobody else can.
	const runs = state.wolfRuns ?? {};
	const rest = (id: string) => Number((runs[id] ?? 0) >= MOST_RUNS);
	const wolves = ready
		.map((p, i) => ({ id: p.id, roll: draw.dice[i] }))
		.sort((a, b) => rest(a.id) - rest(b.id) || a.roll - b.roll)
		.slice(0, wolvesFor(settings.wolves, ready.length))
		.map((w) => w.id);
	const game: WolfGame = {
		deal: room.phaseId + 1,
		round: last ? last.round + (kind === 'next' ? 1 : 0) : 1,
		word: draw.word,
		category: draw.category,
		sees: settings.sees,
		know: settings.wolvesKnow,
		redemption: settings.redemption,
		rounds: settings.rounds,
		playing,
		names: Object.fromEntries(ready.map((p) => [p.id, p.name])),
		wolves,
		given:
			settings.sees === 'hint' || settings.sees === 'both'
				? Object.fromEntries(wolves.map((id, i) => [id, draw.wolfWords[i]]))
				: {},
		clueRound: 1,
		speaker: null,
		clues: {},
		votes: {},
		hidden: false,
		spoken: [],
		out: [],
		caught: [],
		right: [],
		guesses: {},
		plus: {}
	};
	return {
		state: {
			...state,
			scores: levelScores(last ? state.scores : {}, here),
			phase: live ? 'spoken' : 'word',
			wolf: game,
			used: nowUsed(state.used, draw),
			// Anyone sitting this one out keeps their count.
			wolfRuns: {
				...runs,
				...Object.fromEntries(playing.map((id) => [id, wolves.includes(id) ? (runs[id] ?? 0) + 1 : 0]))
			}
		},
		phaseId: room.phaseId + 1,
		phaseEndsAt: null
	};
}

const BEFORE_VOTES_COUNT: Phase[] = ['word', 'clue', 'said', 'talk', 'vote', 'spoken', 'point'];
/** Why everyone needs a new word mid-round, because of who has left or been removed. Null when they don't. */
export function redealWhy({ state }: Room, players: Player[]): string | null {
	const game = state.wolf;
	if (!game || !BEFORE_VOTES_COUNT.includes(state.phase)) return null;
	const here = suspects(game, players);
	if (game.wolves.some((id) => !here.includes(id))) return 'A wolf left';
	return game.wolves.length > mostWolves(here.length)
		? `There were too many wolves for ${here.length} players`
		: null;
}

/** The next person to give a clue, passing over anyone who has left. */
function toTurn(room: Room, players: Player[], game: WolfGame, from: number, now: number): Step {
	const here = inRoom(players).map((p) => p.id);
	const speaker = game.playing.slice(from).find((id) => here.includes(id));
	if (!speaker) {
		// After the last one, the host decides when to talk.
		const more = game.clueRound < game.rounds;
		return goTo(room, 'said', { ...game, speaker: null }, more ? now + ROUND_BREAK * 1000 : null);
	}
	return goTo(room, 'clue', { ...game, speaker }, endsAt(now, settingsOf(room).clueTime));
}

const nextClues = (room: Room, players: Player[], game: WolfGame, now: number) =>
	toTurn(room, players, { ...game, clueRound: game.clueRound + 1 }, 0, now);

const toVote = (room: Room, now: number) =>
	goTo(room, 'vote', {}, endsAt(now, settingsOf(room).voteTime));

interface Vote {
	picks: string[];
	locked: boolean;
}
/** Each player can send this many during one turn. */
const MOST_BAAS = 15;
const baasIn = (subs: Submission[]) => own(subs, 'baa').reduce((n, s) => n + Number(s.value), 0);
const own = (subs: Submission[], item: string) => subs.filter((s) => s.item === item);
const votesIn = (subs: Submission[]) => own(subs, 'vote').filter((s) => (s.value as Vote).locked);

function afterVote(room: Room, players: Player[], subs: Submission[], now: number): Step {
	const game = room.state.wolf!;
	const votes = Object.fromEntries(own(subs, 'vote').map((s) => [s.player, (s.value as Vote).picks]));
	const out = whoIsOut(Object.values(votes).flat(), game.wolves.length);
	const caught = out.filter((id) => game.wolves.includes(id));
	const next = { ...game, votes, out, caught, chatFrom: room.phaseId + 1 };
	if (!caught.length || !redeems(game)) return toResult(room, players, next, true);
	return goTo(room, 'guess', next, endsAt(now, GUESS_TIME));
}

function afterGuess(room: Room, players: Player[], subs: Submission[], now: number): Step {
	const game = room.state.wolf!;
	const guesses = Object.fromEntries(
		game.caught.map((id) => {
			const sent = own(subs, 'guess').find((s) => s.player === id);
			return [id, sent ? String(sent.value) : null];
		})
	);
	const right = game.caught.filter((id) => letters(guesses[id] ?? '') === letters(game.word));
	const close = game.caught.filter((id) => nearlyRight(guesses[id] ?? '', game.word));
	const next = { ...game, guesses, right, close, paused: null };
	if (!close.length) return toResult(room, players, next, true);
	return goTo(room, 'check', next, endsAt(now, CHECK_TIME * close.length));
}

/** The votes on one guess. The wolf who made it has none. */
function checkVotes(game: WolfGame, id: string, subs: Submission[]) {
	const cast = own(subs, `same:${id}`).filter((s) => s.player !== id && game.playing.includes(s.player));
	const yes = cast.filter((s) => s.value === true).length;
	return { cast, yes, no: cast.length - yes };
}

/** True once enough people agree, either way, on every guess. */
const checkSettled = (game: WolfGame, players: Player[], subs: Submission[], now: number) =>
	(game.close ?? []).every((id) => {
		const voters = inRoom(players)
			.filter((p) => p.id !== id && game.playing.includes(p.id) && isConnected(p, now))
			.map((p) => p.id);
		const cast = checkVotes(game, id, subs).cast.filter((s) => voters.includes(s.player));
		const yes = cast.filter((s) => s.value === true).length;
		return voters.length > 0 && Math.max(yes, cast.length - yes) >= Math.ceil(voters.length * MAJORITY);
	});

/** As in Sheeple, a guess needs more than half of the votes cast. */
function afterCheck(room: Room, players: Player[], subs: Submission[]): Step {
	const game = room.state.wolf!;
	const passed = (game.close ?? []).filter((id) => {
		const { yes, no } = checkVotes(game, id, subs);
		return yes > no;
	});
	return toResult(room, players, { ...game, paused: null, right: [...game.right, ...passed] }, true);
}

/** Timers, and everyone having done their part. */
export function advanceWolf(
	room: Room,
	players: Player[],
	subs: Submission[],
	now: number
): Step | null {
	const { phase, wolf: game } = room.state;
	if (!game) return null;
	const due = dueAt(room);
	const timeUp = due !== null && now >= due;
	const here = inRoom(players);
	// With a timer, someone who dropped has until it runs out. Without one, nobody waits for them.
	const awaited = (ids: string[]) =>
		here.filter((p) => ids.includes(p.id) && (due !== null || isConnected(p, now)));
	const allIn = (ids: string[], sent: Submission[]) =>
		awaited(ids).every((p) => sent.some((s) => s.player === p.id));

	switch (phase) {
		case 'word': {
			const ready = own(subs, 'ready');
			return ready.length && allIn(game.playing, ready) ? toTurn(room, players, game, 0, now) : null;
		}
		case 'clue': {
			const id = game.speaker!;
			const clue = own(subs, 'clue').find((s) => s.player === id);
			if (!clue && !timeUp && awaited([id]).length) return null;
			const mine = [...(game.clues[id] ?? [])];
			// Someone who was away for an earlier clue round has a gap to fill.
			while (mine.length < game.clueRound - 1) mine.push(null);
			mine[game.clueRound - 1] = clue ? String(clue.value) : null;
			const next = { ...game, clues: { ...game.clues, [id]: mine } };
			return toTurn(room, players, next, game.playing.indexOf(id) + 1, now);
		}
		case 'said':
			return timeUp ? nextClues(room, players, game, now) : null;
		case 'talk':
			return timeUp ? toVote(room, now) : null;
		case 'vote': {
			const sent = votesIn(subs);
			if (!timeUp && !(sent.length && allIn(game.playing, sent))) return null;
			return afterVote(room, players, subs, now);
		}
		case 'guess':
			return timeUp || allIn(game.caught, own(subs, 'guess')) ? afterGuess(room, players, subs, now) : null;
		case 'check':
			if (game.paused) return null;
			return timeUp || checkSettled(game, players, subs, now) ? afterCheck(room, players, subs) : null;
		default:
			return null;
	}
}

// ---- What the host can do ----

/** Everyone still here who can be voted for. */
const suspects = (game: WolfGame, players: Player[]) =>
	inRoom(players).filter((p) => game.playing.includes(p.id)).map((p) => p.id);
function spokenLimits(game: WolfGame, players: Player[]) {
	const n = suspects(game, players).length;
	return { most: n * game.wolves.length, each: n - 1 };
}

export function wolfAction(
	room: Room,
	players: Player[],
	subs: Submission[],
	action: HostAction,
	now: number,
	draw?: Word
): Step | { error: string } {
	const { state } = room;
	const { phase } = state;
	const same = { state };
	if (action.type === 'start') return newWord(room, players, draw!, now, 'first');
	const game = state.wolf;
	if (!game) return same;
	const keep = (changes: Partial<WolfGame>) => ({ state: { ...state, wolf: { ...game, ...changes } } });

	switch (action.type) {
		case 'goOn': {
			const clueRound = game.clueRound + 1;
			const more = clueRound <= game.rounds;
			if (phase === 'word') return toTurn(room, players, game, 0, now);
			if (phase === 'said') {
				if (more) return nextClues(room, players, game, now);
				const { talkTime } = settingsOf(room);
				return talkTime ? goTo(room, 'talk', {}, endsAt(now, talkTime)) : toVote(room, now);
			}
			if (phase === 'spoken') return more ? goTo(room, 'spoken', { clueRound }) : goTo(room, 'point', {});
			if (phase === 'point') {
				const out = whoIsOut(game.spoken, game.wolves.length);
				return goTo(room, 'reveal', { out, caught: out.filter((id) => game.wolves.includes(id)) });
			}
			return same;
		}
		case 'toVote':
			return phase === 'talk' ? toVote(room, now) : same;
		case 'closeVote':
			return phase === 'check' ? afterCheck(room, players, subs) : same;
		case 'pause': {
			if (phase !== 'check' || game.paused) return same;
			const left = room.phaseEndsAt === null ? null : Math.max(0, room.phaseEndsAt - now);
			return { ...keep({ paused: { left } }), phaseEndsAt: null };
		}
		case 'resume': {
			if (phase !== 'check' || !game.paused) return same;
			const { left } = game.paused;
			return { ...keep({ paused: null }), phaseEndsAt: left === null ? null : now + left };
		}
		case 'hide':
		case 'show':
			return phase === 'spoken' || phase === 'point' ? keep({ hidden: action.type === 'hide' }) : same;
		case 'addVote': {
			if (phase !== 'point' || !suspects(game, players).includes(action.player)) return same;
			const { most, each } = spokenLimits(game, players);
			if (game.spoken.length >= most) return { error: 'Every vote is in.' };
			if (game.spoken.filter((id) => id === action.player).length >= each)
				return { error: "Nobody can vote for themselves, so that's the most they can get." };
			return keep({ spoken: [...game.spoken, action.player] });
		}
		case 'undoVote':
			return phase === 'point' && game.spoken.length ? keep({ spoken: game.spoken.slice(0, -1) }) : same;
		case 'gotIt': {
			if (phase !== 'reveal' || !redeems(game) || !game.caught.includes(action.player)) return same;
			const others = game.right.filter((id) => id !== action.player);
			return keep({ right: action.on ? [...others, action.player] : others });
		}
		case 'showWord':
			if (phase !== 'reveal') return same;
			return toResult(room, players, game, settingsOf(room).keepScore && game.spoken.length > 0);
		case 'next': {
			if (phase !== 'result') return same;
			const winners = champions(room, players);
			return winners.length ? toOver(room, winners) : newWord(room, players, draw!, now, 'next');
		}
		case 'again':
			return phase === 'over' ? toLobby(room) : same;
		case 'skip':
			if (['lobby', 'result', 'over'].includes(phase)) return same;
			return newWord(room, players, draw!, now, 'skip');
		case 'end':
			return phase === 'lobby' ? same : toLobby(room);
		default:
			return { error: 'Unknown action.' };
	}
}

const toLobby = (room: Room): Step => ({
	state: { ...room.state, phase: 'lobby', scores: {}, wolf: null },
	phaseId: room.phaseId + 1,
	phaseEndsAt: null
});

/** Takes a removed player's spoken votes away. The rest of the round copes with them being gone. */
export const forgetInWolf = (game: WolfGame | null | undefined, id: string) =>
	game ? { ...game, spoken: game.spoken.filter((v) => v !== id) } : null;

// ---- What players send in ----

/** Whether this player can chat now. Wolves can't while any of them is guessing, as the sheep may say the word. */
function canChat({ state }: Room, player: string): boolean {
	const { phase, settings, wolf: game } = state;
	if (!game || settings.mode === 'live') return false;
	if (phase === 'guess') return !game.wolves.includes(player);
	return ['talk', 'check', 'result'].includes(phase);
}

/** Checks something a player sent in. Null means it came too late, and is ignored. */
export function readWolfSubmission(
	room: Room,
	players: Player[],
	subs: Submission[],
	player: string,
	body: Record<string, unknown>
): { item: string; value: unknown } | { error: string } | null {
	const { phase, wolf: game } = room.state;
	if (!game || body.phaseId !== room.phaseId) return null;
	// Once the round is over, anyone in the room can talk about it.
	if (!game.playing.includes(player) && !(phase === 'result' && body.type === 'say')) return null;
	const already = (item: string) => own(subs, item).some((s) => s.player === player);
	switch (body.type) {
		case 'ready':
			return phase === 'word' ? { item: 'ready', value: true } : null;
		case 'clue': {
			if (phase !== 'clue' || game.speaker !== player || already('clue')) return null;
			const text = cleanText(body.text, ANSWER_MAX);
			if (!text) return { error: `Your clue needs 1 to ${ANSWER_MAX} characters.` };
			const wolf = game.wolves.includes(player);
			// A wolf who hits on the word itself is told, so they can hide it better. Close ones get no such help.
			if (wolf && letters(text) === letters(game.word))
				return { error: "That's the secret word! Only you can see this. Pick another clue, so the sheep believe you." };
			if (!wolf && givesAway(text, game.word))
				return { error: "You can't use the secret word." };
			// Everyone can see the clues, so a wolf can be told this.
			const said = alreadySaid(text, game.clues);
			if (said) return { error: `"${said.word}" has already been said. Try another word.` };
			return { item: 'clue', value: text };
		}
		case 'baa': {
			if (phase !== 'clue' || game.speaker === player) return null;
			const sent = baasIn(subs.filter((s) => s.player === player));
			return sent < MOST_BAAS ? { item: 'baa', value: sent + 1 } : null;
		}
		case 'say': {
			if (!canChat(room, player)) return null;
			return readMessage(body.text);
		}
		case 'vote': {
			if (phase === 'check') {
				const id = String(body.id);
				if (typeof body.same !== 'boolean' || id === player || !game.close?.includes(id)) return null;
				return { item: `same:${id}`, value: body.same };
			}
			if (phase !== 'vote' || votesIn(subs).some((s) => s.player === player)) return null;
			const others = suspects(game, players).filter((id) => id !== player);
			const need = Math.min(game.wolves.length, others.length);
			const picks = Array.isArray(body.picks) ? [...new Set(body.picks as unknown[])] : [];
			if (!picks.length || picks.length > need || !picks.every((id) => others.includes(id as string)))
				return { error: 'Pick again. Someone may have left.' };
			// Too few only counts when time runs out.
			return { item: 'vote', value: { picks, locked: picks.length === need } };
		}
		case 'guess': {
			if (phase !== 'guess' || !game.caught.includes(player) || already('guess')) return null;
			const text = cleanText(body.text, ANSWER_MAX);
			return text ? { item: 'guess', value: text } : { error: `Your guess needs 1 to ${ANSWER_MAX} characters.` };
		}
	}
	return null;
}

// ---- What one screen may see ----

const seesCategory = ({ sees }: WolfGame) => sees === 'category' || sees === 'both';

function cardOf(game: WolfGame, me: string | null, ended: boolean): WolfCard | null {
	if (!me || !game.playing.includes(me) || (game.hidden && !ended)) return null;
	if (!game.wolves.includes(me)) return { role: 'sheep', word: game.word, category: game.category };
	return {
		role: 'wolf',
		...(seesCategory(game) && { category: game.category }),
		...(game.given[me] && { hint: game.given[me] }),
		...(game.know && { others: game.wolves.filter((id) => id !== me) })
	};
}

function toldOf(game: WolfGame): NonNullable<WolfView['result']>['told'] {
	const told = {
		...(seesCategory(game) && { category: game.category }),
		...(Object.keys(game.given).length && { hints: game.given })
	};
	return Object.keys(told).length ? told : null;
}
/** Each thing the wolves were told, for anyone to say it was a bad one. */
export const hintsGiven = (told: ReturnType<typeof toldOf>): string[] => [
	...new Set([...(told?.category ? [told.category] : []), ...Object.values(told?.hints ?? {})])
];
export const hintsIn = (game: WolfGame) => hintsGiven(toldOf(game));
/** "The wolf's clue was ...", a line for each thing the wolves were told. */
export function toldLines({ result, wolfCount }: WolfView, who: (id: string) => string): string[] {
	const told = result?.told;
	if (!told) return [];
	return [
		...(told.category ? [`The ${wolfCount > 1 ? 'wolves were' : 'wolf was'} told: ${told.category}`] : []),
		...Object.entries(told.hints ?? {}).map(
			([id, hint]) => `${who(id) === 'You' ? 'Your' : `${who(id)}'s`} hint was: ${hint}`
		)
	];
}

export function wolfView(
	room: Room,
	players: Player[],
	subs: Submission[],
	viewer: Viewer
): WolfView | null {
	const { state } = room;
	const { phase, wolf: game } = state;
	if (!game || phase === 'lobby') return null;
	const me = viewer === 'tv' ? null : viewer.player;
	const mine = (item: string) => own(subs, item).find((s) => s.player === me)?.value;
	const from = (sent: Submission[]) => sent.map((s) => s.player);
	const ended = ['reveal', 'result', 'over'].includes(phase);
	return {
		deal: game.deal,
		round: game.round,
		rounds: game.rounds,
		wolfCount: game.wolves.length,
		know: game.know,
		redemption: redeems(game),
		sees: game.sees,
		playing: game.playing,
		gone: game.playing.filter((id) => !suspects(game, players).includes(id)),
		names: {
			...game.names,
			...Object.fromEntries(
				players.filter((p) => game.playing.includes(p.id)).map((p) => [p.id, p.name])
			)
		},
		card: cardOf(game, me, ended),
		hidden: game.hidden && !ended,
		clueRound: game.clueRound,
		speaker: game.speaker,
		clues: game.clues,
		baas: phase === 'clue' ? baasIn(subs) : null,
		ready: phase === 'word' ? from(own(subs, 'ready')) : null,
		chat:
			me && canChat(room, me)
				? messagesIn(subs)
				: null,
		// Only who is in. Nobody else's vote goes out until voting ends.
		voting:
			phase === 'vote'
				? { voted: from(votesIn(subs)), mine: (mine('vote') as Vote | undefined)?.picks ?? null }
				: null,
		guessing:
			phase === 'guess'
				? {
						caught: game.caught,
						done: from(own(subs, 'guess')),
						mine: (mine('guess') as string | undefined) ?? null
					}
				: null,
		checking:
			phase === 'check'
				? {
						word: game.word,
						guesses: (game.close ?? []).map((id) => {
							const { yes, no } = checkVotes(game, id, subs);
							return {
								id,
								text: game.guesses[id] ?? '',
								yes,
								no,
								mine: (mine(`same:${id}`) as boolean | undefined) ?? null
							};
						}),
						paused: game.paused ?? null
					}
				: null,
		counts: phase === 'point' ? countsView(game, players) : null,
		reveal: ended
			? {
					wolves: game.wolves,
					out: game.out,
					caught: game.caught,
					right: game.right,
					voted: game.spoken.length > 0 || Object.keys(game.votes).length > 0
				}
			: null,
		won: phase === 'result' && champions(room, players).length > 0,
		end: phase === 'over' ? (game.end ?? null) : null,
		result:
			phase === 'result'
				? { word: game.word, told: toldOf(game), votes: game.votes, guesses: game.guesses, close: game.close ?? [], plus: game.plus }
				: null
	};
}

function countsView(game: WolfGame, players: Player[]): WolfView['counts'] {
	const by = Object.fromEntries(
		game.playing.map((id) => [id, game.spoken.filter((v) => v === id).length])
	);
	return { by, total: game.spoken.length, most: spokenLimits(game, players).most };
}
