// The rules of Sheeple online. Plain TypeScript, like engine.ts.
import { ANSWER_MAX, cleanText } from './names.ts';
import { byJoined, inRoom, isConnected } from './players.ts';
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
			}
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
	const ready = here.filter((p) => isConnected(p, now));
	const { least } = GAMES.sheeple;
	if (ready.length < least)
		return { error: `Only ${ready.length} players are connected. Sheeple needs at least ${least}.` };

	const last = kind === 'first' ? null : (state.sheeple ?? null);
	const old = last ? state.scores : {};
	const known = here.flatMap((p) => old[p.id] ?? []);
	const lowest = known.length ? Math.min(...known) : 0;
	// Late joiners start level with whoever is in last place. People who left keep their score.
	const scores = { ...old, ...Object.fromEntries(here.map((p) => [p.id, old[p.id] ?? lowest])) };

	const before = players.find((p) => p.id === last?.shepherd);
	const shepherd =
		kind === 'skip' && ready.some((p) => p.id === before?.id)
			? before!
			: ((before && ready.find((p) => p !== before && byJoined(p, before) > 0)) ?? ready[0]);
	const seconds = (state.settings as SheepleSettings).answerTime;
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
		result: null,
		end: null
	};
	return {
		state: {
			...after,
			phase: 'answer',
			sheeple: game,
			used: [...(question.again ? [] : (state.used ?? [])), question.id]
		},
		phaseId: room.phaseId + 1,
		phaseEndsAt: seconds ? now + seconds * 1000 : null
	};
}

function toEnd(room: Room, players: Player[], result: Standing): Step {
	const { phase } = room.state;
	const { round } = room.state.sheeple!;
	const who = result && 'winner' in result && players.find((p) => p.id === result.winner);
	return goTo(room, 'over', {
		end: {
			winner: who ? { id: who.id, name: who.name } : null,
			rounds: phase === 'results' || phase === 'tie' ? round : round - 1
		}
	});
}

/** The timer, and everyone having locked in. */
export function advanceSheeple(
	room: Room,
	players: Player[],
	subs: Submission[],
	now: number
): Step | null {
	const game = room.state.sheeple;
	if (!game || room.state.phase !== 'answer') return null;
	const { phaseEndsAt } = room;
	if (phaseEndsAt !== null && now >= phaseEndsAt + GRACE) return toMatch(room, players, subs);
	const locked = lockedIn(subs);
	// With a timer, someone who dropped has until it runs out. Without one, nobody waits for them.
	const waiting = inRoom(players).filter(
		(p) =>
			game.playing.includes(p.id) &&
			!locked.includes(p.id) &&
			(phaseEndsAt !== null || isConnected(p, now))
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
		case 'toVote':
			if (phase !== 'match') return same;
			return game.merges.length ? goTo(room, 'vote', {}) : toResults(room, []);
		case 'editMatches': {
			if (phase !== 'vote') return same;
			const votes = game.merges.map((m) => [m.id, votesOn(game, m, subs, state.hostId).votes]);
			return goTo(room, 'match', { votes: Object.fromEntries(votes) });
		}
		case 'closeVote':
			return phase === 'vote' ? toResults(room, subs) : same;
		case 'next': {
			if (phase !== 'results' && phase !== 'tie') return same;
			const result = standing(state, players);
			if (result && 'winner' in result) return toEnd(room, players, result);
			if (result && phase === 'results' && !game.tiebreak) return goTo(room, 'tie', {});
			return newRound(room, players, question!, now, 'next');
		}
		case 'skip':
			if (!['answer', 'match', 'vote'].includes(phase)) return same;
			return newRound(room, players, question!, now, 'skip');
		case 'end':
			return phase === 'lobby' || phase === 'over'
				? same
				: toEnd(room, players, leaders(state, players, 0));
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

/** Checks something a player sent in. Null means it came too late, and is ignored. */
export function readSubmission(
	room: Room,
	subs: Submission[],
	player: string,
	body: Record<string, unknown>
): { item: string; value: unknown } | { error: string } | null {
	const { phase, sheeple: game, hostId } = room.state;
	if (!game?.playing.includes(player) || body.phaseId !== room.phaseId) return null;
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
	viewer: Viewer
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
		result: phase === 'results' ? game.result : null,
		standing: phase === 'results' || phase === 'tie' ? standing(state, players) : null,
		names: Object.fromEntries(
			players
				.filter((p) => game.playing.includes(p.id) || p.id === game.blackSheep)
				.map((p) => [p.id, p.name])
		),
		end: game.end
	};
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
