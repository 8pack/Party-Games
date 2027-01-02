// The rules of Sheeple online. Plain TypeScript, like engine.ts.
import { count, countRound } from './awards.ts';
import { useQueued } from './changes.ts';
import { messagesIn, readMessage } from './chat.ts';
import { ANSWER_MAX, cleanText } from './names.ts';
import { byJoined, inRoom, isConnected, levelScores, nextInTurn, nowUsed } from './players.ts';
import { GAMES, type SheepleSettings } from './settings.ts';
import type {
	Answer,
	Group,
	HostAction,
	Merge,
	Phase,
	Player,
	Question,
	Room,
	RoomState,
	SheepleGame,
	SheepleView,
	Standing,
	Step,
	Submission,
	Viewer
} from './types.ts';

/** Phones send what is typed at zero. This is how long the server waits for it. */
export const GRACE = 2000;
const QUICK_GRACE = 500;
export const MAJORITY = 0.75;
const MOST_BAAS = 30;

// ---- Comparing answers ----

/** Answers with the same key are the same answer: capitals and extra spaces don't count. */
export const keyOf = (text: string) => text.toLowerCase().trim().replace(/\s+/g, ' ');

/** True when one letter was added, dropped or swapped for another. */
export function oneEditApart(a: string, b: string): boolean {
	const [short, long] = [[...a], [...b]].sort((x, y) => x.length - y.length);
	if (long.length - short.length > 1) return false;
	let i = 0;
	while (i < short.length && short[i] === long[i]) i++;
	if (i === long.length) return false; // identical
	const rest = short.length === long.length ? short.slice(i + 1) : short.slice(i);
	return rest.join('') === long.slice(i + 1).join('');
}

const pairId = (a: string, b: string) => JSON.stringify([a, b].sort());
const countOf = (answers: Answer[], key: string) =>
	answers.filter((x) => keyOf(x.text) === key).length;
function labelOf(answers: Answer[], key: string) {
	const [first = '', ...rest] = answers.find((x) => keyOf(x.text) === key)?.text ?? key;
	return first.toUpperCase() + rest.join('');
}

function makeMerge(answers: Answer[], x: string, y: string): Merge {
	const swap = countOf(answers, y) > countOf(answers, x);
	return { id: pairId(x, y), a: swap ? y : x, b: swap ? x : y };
}

/** Sorts answers into groups. Matches chain: A with B and B with C makes one group of three. */
export function groupAnswers(answers: Answer[], merges: Merge[]): Group[] {
	const parent = new Map(answers.map((x) => [keyOf(x.text), keyOf(x.text)]));
	const find = (key: string): string => {
		const up = parent.get(key)!;
		return up === key ? key : find(up);
	};
	for (const m of merges) {
		if (!parent.has(m.a) || !parent.has(m.b)) continue;
		const [a, b] = [find(m.a), find(m.b)];
		if (a !== b) parent.set(b, a);
	}
	const groups = new Map<string, Group>();
	for (const answer of answers) {
		const key = find(keyOf(answer.text));
		if (!groups.has(key)) groups.set(key, { key, label: labelOf(answers, key), members: [] });
		groups.get(key)!.members.push(answer);
	}
	return [...groups.values()];
}

/** Pairs that look like a typing slip and aren't matched already. */
export function findTypos({ answers, merges, apart }: SheepleGame): Merge[] {
	const groups = groupAnswers(answers, merges);
	const home = (key: string) =>
		groups.find((g) => g.members.some((x) => keyOf(x.text) === key))!.key;
	const keys = [...new Set(answers.map((x) => keyOf(x.text)))].filter((k) => [...k].length >= 4);
	return keys
		.flatMap((x, i) =>
			keys.slice(i + 1).flatMap((y) => (oneEditApart(x, y) ? [makeMerge(answers, x, y)] : []))
		)
		.filter((m) => !apart.includes(m.id) && home(m.a) !== home(m.b));
}

// ---- Scoring ----

/** Who wins wool and who is left on their own. */
export function scoreGroups(groups: Group[]): { won: string | null; loner: string | null } {
	const sizes = groups.map((g) => g.members.length);
	const top = Math.max(0, ...sizes);
	const biggest = groups.filter((g) => g.members.length === top);
	const alone = groups.filter((g) => g.members.length === 1);
	return {
		won: top >= 2 && biggest.length === 1 ? biggest[0].key : null,
		loner: alone.length === 1 ? alone[0].members[0].player : null
	};
}

/** The clear leader, or everyone level at the top. The Black Sheep is never counted. */
function leaders(state: RoomState, players: Player[], least: number): Standing {
	const able = inRoom(players).filter(
		(p) => p.id !== state.sheeple?.blackSheep && (state.scores[p.id] ?? -1) >= least
	);
	const top = Math.max(...able.map((p) => state.scores[p.id]));
	const level = able.filter((p) => state.scores[p.id] === top).map((p) => p.id);
	return level.length > 1 ? { tie: level } : level.length ? { winner: level[0] } : null;
}
export const standing = (state: RoomState, players: Player[]) =>
	leaders(state, players, (state.settings as SheepleSettings).goal);

function votesOn(game: SheepleGame, merge: Merge, subs: Submission[], hostId: string) {
	const votes = { ...game.votes[merge.id] };
	for (const s of subs) if (s.item === merge.id) votes[s.player] = s.value === true;
	// Whoever is host now has no vote, even if they cast one before taking over.
	const cast = Object.entries(votes).filter(([id]) => id !== hostId && game.playing.includes(id));
	const yes = cast.filter(([, same]) => same).length;
	return { votes: Object.fromEntries(cast), yes, no: cast.length - yes };
}

/** Everyone who can vote now, and how many must agree on a match to settle it early. */
function voters(room: Room, players: Player[], now: number) {
	const { hostId, sheeple: game, settings } = room.state;
	const ids = inRoom(players)
		.filter((p) => p.id !== hostId && game!.playing.includes(p.id) && isConnected(p, now))
		.map((p) => p.id);
	const early = (settings as SheepleSettings).matchMajority && ids.length > 0;
	return { ids, need: early ? Math.ceil(ids.length * MAJORITY) : null };
}

/** True once enough people agree, either way, on every match. */
function voteSettled(room: Room, players: Player[], subs: Submission[], now: number): boolean {
	const game = room.state.sheeple!;
	const { ids, need } = voters(room, players, now);
	if (need === null || !game.merges.length) return false;
	return game.merges.every((m) => {
		const { votes } = votesOn(game, m, subs, room.state.hostId);
		const cast = ids.filter((id) => Object.hasOwn(votes, id));
		const yes = cast.filter((id) => votes[id]).length;
		return Math.max(yes, cast.length - yes) >= need;
	});
}

/** When the server acts on the timer: a moment after it reaches zero. */
export const dueAt = ({ game, phaseEndsAt, state: { phase } }: Room) => {
	if (phaseEndsAt === null) return null;
	// Sheeple votes, votes on a guess and chat messages are sent at the tap. Everything else is sent at zero.
	const quick = phase === 'said' || phase === 'talk' || phase === 'check' || (phase === 'vote' && game === 'sheeple');
	return phaseEndsAt + (quick ? QUICK_GRACE : GRACE);
};

// ---- Moving between phases ----

const goTo = (
	room: Room,
	phase: Phase,
	game: Partial<SheepleGame>,
	more: Partial<RoomState> = {},
	phaseEndsAt: number | null = null
): Step => ({
	state: { ...room.state, ...more, phase, sheeple: { ...room.state.sheeple!, ...game } },
	phaseId: room.phaseId + 1,
	phaseEndsAt
});

function readAnswer(value: unknown): { text: string; locked: boolean } {
	const v = value as { text?: unknown; locked?: unknown };
	return { text: String(v?.text ?? ''), locked: v?.locked === true };
}

/** Ends answering: the answers move into the room, where everyone can see them. */
function toMatch(room: Room, players: Player[], subs: Submission[]): Step {
	const game = room.state.sheeple!;
	const answers = players
		.filter((p) => game.playing.includes(p.id))
		.sort(byJoined)
		.flatMap((p) => {
			const sub = subs.find((s) => s.player === p.id && s.item === '');
			const text = sub ? readAnswer(sub.value).text : '';
			return text ? [{ player: p.id, text }] : [];
		});
	return goTo(room, 'match', { answers });
}

function toResults(room: Room, subs: Submission[]): Step {
	const { scores, hostId } = room.state;
	const game = room.state.sheeple!;
	const passed = game.merges.filter((m) => {
		const { yes, no } = votesOn(game, m, subs, hostId);
		return yes > no;
	});
	const groups = groupAnswers(game.answers, passed).sort(
		(a, b) => b.members.length - a.members.length
	);
	const { won, loner } = scoreGroups(groups);
	const winners = groups.find((g) => g.key === won)?.members ?? [];
	const label = (key: string) => labelOf(game.answers, key);
	const gains = Object.fromEntries(
		groups.flatMap((g) =>
			g.members.map(({ player }) => [
				player,
				{ flock: g.key === won ? 1 : 0, alone: g.members.length === 1 ? 1 : 0, black: player === loner ? 1 : 0 }
			])
		)
	);
	return goTo(
		room,
		'results',
		{
			blackSheep: loner ?? game.blackSheep,
			result: {
				groups,
				won,
				loner,
				votedDown: game.merges
					.filter((m) => !passed.includes(m))
					.map((m) => `${label(m.b)} and ${label(m.a)}`)
			}
		},
		{
			scores: {
				...scores,
				...Object.fromEntries(winners.map((w) => [w.player, (scores[w.player] ?? 0) + 1]))
			},
			tally: count(room.state.tally, gains),
			played: countRound(room.state.played, 'sheeple', game.round)
		}
	);
}

function newRound(
	room: Room,
	players: Player[],
	question: Question,
	now: number,
	kind: 'first' | 'next' | 'skip'
): Step | { error: string } {
	const { state } = room;
	const here = inRoom(players).sort(byJoined);
	// A new round is when saved settings start.
	const next = useQueued(state, 'sheeple', here.length, now);
	// In person, phones lock while people talk, so everyone in the room is in the round.
	const live = state.settings.mode === 'live';
	const ready = here.filter((p) => live || isConnected(p, now));
	const { least } = GAMES.sheeple;
	if (ready.length < least)
		return { error: `Only ${ready.length} players are connected. Sheeple needs at least ${least}.` };

	const last = kind === 'first' ? null : (state.sheeple ?? null);
	const scores = levelScores(last ? state.scores : {}, here);
	const shepherd = nextInTurn(players, ready, last?.shepherd, kind === 'skip');
	const seconds = (next.settings as SheepleSettings).answerTime;
	const after = { ...state, scores };
	const tied = last && standing(after, players);
	const game: SheepleGame = {
		round: last ? last.round + (kind === 'next' ? 1 : 0) : 1,
		question: question.text,
		shepherd: shepherd.id,
		tiebreak: !!tied && 'tie' in tied,
		playing: ready.map((p) => p.id),
		blackSheep: last?.blackSheep ?? null,
		answers: [],
		merges: [],
		apart: [],
		votes: {},
		marks: live ? { won: [], blackSheep: last?.blackSheep ?? null } : null,
		result: null,
		end: null
	};
	return {
		state: {
			...next,
			scores,
			phase: live ? 'live' : 'answer',
			sheeple: game,
			used: nowUsed(state.used, question)
		},
		phaseId: room.phaseId + 1,
		phaseEndsAt: seconds && !live ? now + seconds * 1000 : null
	};
}

/** In person: adds up what the host tapped for this question. `finished` is whether it counts as a round played. */
function countMarks(state: RoomState, finished = true): RoomState {
	const { marks, ...game } = state.sheeple!;
	if (!marks) return state;
	// Keeping the Black Sheep from the last question isn't becoming it.
	const black = marks.blackSheep !== game.blackSheep ? marks.blackSheep : null;
	const ids = [...new Set([...marks.won, ...(black ? [black] : [])])];
	return {
		...state,
		...(finished && { played: countRound(state.played, 'sheeple', game.round) }),
		tally: count(
			state.tally,
			Object.fromEntries(ids.map((id) => [id, { flock: marks.won.includes(id) ? 1 : 0, black: id === black ? 1 : 0 }]))
		),
		scores: {
			...state.scores,
			...Object.fromEntries(marks.won.map((id) => [id, (state.scores[id] ?? 0) + 1]))
		},
		sheeple: { ...game, blackSheep: marks.blackSheep, marks: null }
	};
}

function toEnd(room: Room, players: Player[], result: Standing, counted = true): Step {
	const { phase } = room.state;
	const { round } = room.state.sheeple!;
	const who = result && 'winner' in result && players.find((p) => p.id === result.winner);
	return goTo(
		room,
		'over',
		{
			chatFrom: room.phaseId + 1,
			end: {
				winner: who ? { id: who.id, name: who.name } : null,
				rounds: phase === 'results' || phase === 'tie' || (phase === 'live' && counted) ? round : round - 1
			}
		},
		{ tally: count(room.state.tally, who ? { [who.id]: { wins: 1 } } : {}) }
	);
}

/** The timers, everyone having locked in, and a clear majority in the vote. */
export function advanceSheeple(
	room: Room,
	players: Player[],
	subs: Submission[],
	now: number
): Step | null {
	const { sheeple: game, phase } = room.state;
	const due = dueAt(room);
	const timeUp = due !== null && now >= due;
	if (game && phase === 'vote' && !game.paused)
		return timeUp || voteSettled(room, players, subs, now) ? toResults(room, subs) : null;
	if (!game || phase !== 'answer') return null;
	if (timeUp) return toMatch(room, players, subs);
	const locked = lockedIn(subs);
	// With a timer, someone who dropped has until it runs out. Without one, nobody waits for them.
	const waiting = inRoom(players).filter(
		(p) =>
			game.playing.includes(p.id) &&
			!locked.includes(p.id) &&
			(due !== null || isConnected(p, now))
	);
	return locked.length && !waiting.length ? toMatch(room, players, subs) : null;
}

const lockedIn = (subs: Submission[]) =>
	subs.filter((s) => s.item === '' && readAnswer(s.value).locked).map((s) => s.player);

// ---- What people can do ----

export function sheepleAction(
	room: Room,
	players: Player[],
	subs: Submission[],
	action: HostAction,
	now: number,
	question?: Question
): (Step & { unvote?: string }) | { error: string } {
	const { state } = room;
	const { phase } = state;
	const same = { state };
	if (action.type === 'start') return newRound(room, players, question!, now, 'first');
	const game = state.sheeple;
	if (!game) return same;
	const keep = (changes: Partial<SheepleGame>) => ({
		state: { ...state, sheeple: { ...game, ...changes } }
	});

	switch (action.type) {
		case 'goOn':
			if (phase !== 'answer') return same;
			if (!lockedIn(subs).length) return { error: 'Wait for at least one answer.' };
			return toMatch(room, players, subs);
		case 'match': {
			if (phase !== 'match') return same;
			const groups = groupAnswers(game.answers, game.merges);
			const home = (key: string) =>
				groups.find((g) => g.members.some((x) => keyOf(x.text) === key))?.key;
			const [a, b] = [home(action.a), home(action.b)];
			if (!a || !b) return { error: "That answer isn't here any more." };
			if (a === b) return same;
			return keep({ merges: [...game.merges, makeMerge(game.answers, action.a, action.b)] });
		}
		case 'apart':
			if (phase !== 'match' || !findTypos(game).some((m) => m.id === action.id)) return same;
			return keep({ apart: [...game.apart, action.id] });
		case 'undo': {
			if (phase !== 'match' && phase !== 'vote') return same;
			const { [action.id]: _, ...votes } = game.votes;
			const merges = game.merges.filter((m) => m.id !== action.id);
			return { ...keep({ merges, votes }), unvote: action.id };
		}
		case 'toVote': {
			if (phase !== 'match') return same;
			if (!game.merges.length) return toResults(room, []);
			const time = (state.settings as SheepleSettings).matchTime * 1000 * game.merges.length;
			return goTo(room, 'vote', { paused: null }, {}, time ? now + time : null);
		}
		case 'pause': {
			if (phase !== 'vote' || game.paused) return same;
			const left = room.phaseEndsAt === null ? null : Math.max(0, room.phaseEndsAt - now);
			return { ...keep({ paused: { left } }), phaseEndsAt: null };
		}
		case 'resume': {
			if (phase !== 'vote' || !game.paused) return same;
			const { left } = game.paused;
			return { ...keep({ paused: null }), phaseEndsAt: left === null ? null : now + left };
		}
		case 'wool':
		case 'sheep': {
			const { marks } = game;
			if (phase !== 'live' || !marks) return same;
			if (!game.playing.includes(action.player)) return { error: 'They join from the next question.' };
			if (action.type === 'wool') {
				const others = marks.won.filter((id) => id !== action.player);
				return keep({ marks: { ...marks, won: action.on ? [...others, action.player] : others } });
			}
			if (!action.on && marks.blackSheep !== action.player) return same;
			return keep({ marks: { ...marks, blackSheep: action.on ? action.player : null } });
		}
		case 'editMatches': {
			if (phase !== 'vote') return same;
			const votes = game.merges.map((m) => [m.id, votesOn(game, m, subs, state.hostId).votes]);
			return goTo(room, 'match', { votes: Object.fromEntries(votes) });
		}
		case 'closeVote':
			return phase === 'vote' ? toResults(room, subs) : same;
		case 'next': {
			if (!['results', 'live', 'tie'].includes(phase)) return same;
			const scored = { ...room, state: countMarks(state) };
			const result = standing(scored.state, players);
			if (result && 'winner' in result) return toEnd(scored, players, result);
			if (result && phase !== 'tie' && !game.tiebreak) return goTo(scored, 'tie', {});
			return newRound(scored, players, question!, now, 'next');
		}
		case 'skip':
			if (!['answer', 'match', 'vote', 'live'].includes(phase)) return same;
			return newRound(room, players, question!, now, 'skip');
		case 'end': {
			if (phase === 'lobby' || phase === 'over') return same;
			const counted = !!game.marks?.won.length;
			const scored = { ...room, state: countMarks(state, counted) };
			return toEnd(scored, players, leaders(scored.state, players, 0), counted);
		}
		case 'again':
			if (phase !== 'over') return same;
			return {
				state: { ...state, phase: 'lobby', scores: {}, sheeple: null },
				phaseId: room.phaseId + 1,
				phaseEndsAt: null
			};
		default:
			return { error: 'Unknown action.' };
	}
}

/** In person, people just talk. */
const canChat = ({ state }: Room) => state.phase === 'over' && state.settings.mode === 'online';

/** Checks something a player sent in. Null means it came too late, and is ignored. */
export function readSubmission(
	room: Room,
	subs: Submission[],
	player: string,
	body: Record<string, unknown>
): { item: string; value: unknown } | { error: string } | null {
	const { phase, sheeple: game, hostId } = room.state;
	if (!game || body.phaseId !== room.phaseId) return null;
	// Once the game is over, anyone in the room can talk about it.
	if (body.type === 'say') return canChat(room) ? readMessage(body.text) : null;
	if (!game.playing.includes(player)) return null;
	if (body.type === 'answer' && phase === 'answer') {
		const text = cleanText(body.text, ANSWER_MAX);
		if (!text) return { error: `Your answer needs 1 to ${ANSWER_MAX} characters.` };
		return { item: '', value: { text, locked: body.locked !== false } };
	}
	if (body.type === 'baa' && phase === 'answer') {
		if (!lockedIn(subs).includes(player)) return null;
		const sent = Number(subs.find((s) => s.player === player && s.item === 'baa')?.value ?? 0);
		return sent < MOST_BAAS ? { item: 'baa', value: sent + 1 } : null;
	}
	if (body.type === 'vote' && phase === 'vote') {
		if (player === hostId) return { error: "The host doesn't vote." };
		if (typeof body.same !== 'boolean' || !game.merges.some((m) => m.id === body.id)) return null;
		return { item: String(body.id), value: body.same };
	}
	return null;
}

/** Clears a removed player out of the round in progress. */
export function forgetPlayer(game: SheepleGame | null | undefined, id: string) {
	if (!game) return null;
	const answers = game.answers.filter((a) => a.player !== id);
	const keys = new Set(answers.map((a) => keyOf(a.text)));
	const groups = game.result?.groups
		.map((g) => ({ ...g, members: g.members.filter((m) => m.player !== id) }))
		.filter((g) => g.members.length);
	return {
		...game,
		answers,
		playing: game.playing.filter((p) => p !== id),
		blackSheep: game.blackSheep === id ? null : game.blackSheep,
		marks: game.marks && {
			won: game.marks.won.filter((p) => p !== id),
			blackSheep: game.marks.blackSheep === id ? null : game.marks.blackSheep
		},
		merges: game.merges.filter((m) => keys.has(m.a) && keys.has(m.b)),
		votes: Object.fromEntries(
			Object.entries(game.votes).map(([match, { [id]: _, ...votes }]) => [match, votes])
		),
		result: game.result && {
			...game.result,
			groups: groups!,
			loner: game.result.loner === id ? null : game.result.loner
		}
	};
}

// ---- What one screen may see ----

export function sheepleView(
	room: Room,
	players: Player[],
	subs: Submission[],
	viewer: Viewer,
	now: number
): SheepleView | null {
	const { state } = room;
	const { phase, sheeple: game } = state;
	if (!game || phase === 'lobby') return null;
	const me = viewer === 'tv' ? null : viewer.player;
	const matching = phase === 'match' || phase === 'vote';
	return {
		round: game.round,
		question: game.question,
		shepherd: game.shepherd,
		tiebreak: game.tiebreak,
		playing: game.playing,
		blackSheep: game.blackSheep,
		// Nobody else's answer goes out until answering ends.
		answering: phase === 'answer' ? answeringView(subs, me) : null,
		board: matching ? boardView(state, game, subs, me) : null,
		voting: phase === 'vote' ? votingView(room, players, now) : null,
		marks: phase === 'live' ? (game.marks ?? null) : null,
		result: phase === 'results' ? game.result : null,
		standing: phase === 'results' || phase === 'tie' ? standing(state, players) : null,
		names: Object.fromEntries(
			players
				.filter((p) => game.playing.includes(p.id) || p.id === game.blackSheep)
				.map((p) => [p.id, p.name])
		),
		end: game.end,
		chat: me && canChat(room) ? messagesIn(subs) : null
	};
}

function votingView(room: Room, players: Player[], now: number): SheepleView['voting'] {
	const { ids, need } = voters(room, players, now);
	return { voters: ids.length, need, paused: room.state.sheeple!.paused ?? null };
}

function answeringView(subs: Submission[], me: string | null): SheepleView['answering'] {
	const mine = subs.find((s) => s.player === me && s.item === '');
	return {
		locked: lockedIn(subs),
		mine: mine ? readAnswer(mine.value) : null,
		baas: subs.reduce((n, s) => n + (s.item === 'baa' ? Number(s.value) : 0), 0)
	};
}

function boardView(
	{ hostId }: RoomState,
	game: SheepleGame,
	subs: Submission[],
	me: string | null
): SheepleView['board'] {
	const { answers, merges } = game;
	const groups = groupAnswers(answers, merges);
	const label = (key: string) => labelOf(answers, key);
	const answered = new Set(answers.map((a) => a.player));
	return {
		groups: groups.map((g) => ({
			...g,
			same: g.members.some((m) => countOf(answers, keyOf(m.text)) > 1)
		})),
		matches: merges.map((m) => {
			const { votes, yes, no } = votesOn(game, m, subs, hostId);
			const group = groups.find((g) => g.members.some((x) => keyOf(x.text) === m.a))!.key;
			const mine = me && Object.hasOwn(votes, me) ? votes[me] : null;
			return { id: m.id, from: label(m.b), to: label(m.a), group, yes, no, mine };
		}),
		typos:
			me === hostId
				? findTypos(game).map((m) => ({ ...m, from: label(m.b), to: label(m.a) }))
				: [],
		blank: game.playing.filter((id) => !answered.has(id))
	};
}
