// The rules. Plain TypeScript: no database, no Svelte, no clock of its own.
import { awardsFor } from './awards.ts';
import { dislikable, dislikeItem } from './dislike.ts';
import { reactionsView, readReaction } from './reactions.ts';
import { changeSettings, defaultsFor, GAMES, otherGame, startProblem, type GameId } from './settings.ts';
import { byJoined, inRoom, isConnected } from './players.ts';
import {
	advanceSheeple,
	forgetPlayer,
	readSubmission as readSheeple,
	sheepleAction,
	sheepleView
} from './sheeple.ts';
import {
	advanceWolf,
	forgetInWolf,
	hintsIn,
	newWord,
	readWolfSubmission,
	redealWhy,
	wolfAction,
	wolfView
} from './wolf.ts';
import type {
	Draw,
	HostAction,
	Notice,
	Phase,
	Player,
	Question,
	Room,
	RoomState,
	RoomView,
	Step,
	Submission,
	Viewer,
	Word
} from './types.ts';

export const HOST_WAIT = { online: 60_000, live: 5 * 60_000 };

/** Settings can change here. In the middle of a round, changes wait. */
export const betweenRounds = (phase: Phase) =>
	['lobby', 'results', 'live', 'tie', 'over', 'result', 'awards'].includes(phase);

/** Puts queued settings in place. How you play can only change in the lobby, so that may have to wait longer. */
function useQueued(state: RoomState, game: GameId, here: number): RoomState {
	const { queued, ...rest } = state;
	if (!queued) return state;
	const { mode, ...others } = queued;
	const wait = mode !== undefined && state.phase !== 'lobby';
	const settings = changeSettings(game, state.settings, wait ? others : queued) ?? state.settings;
	// More people may have joined since.
	const maxPlayers = Math.max(settings.maxPlayers, Math.min(here, state.settings.maxPlayers));
	return { ...rest, settings: { ...settings, maxPlayers }, ...(wait ? { queued: { mode } } : {}) };
}
const settle = (step: Step, game: GameId, players: Player[]): Step =>
	step.state.queued && betweenRounds(step.state.phase)
		? { ...step, state: useQueued(step.state, step.game ?? game, inRoom(players).length) }
		: step;
/** The room as the next round will have it, for when a new one starts in the middle of another. */
export const forNextRound = (room: Room, players: Player[]): Room => ({
	...room,
	state: useQueued(room.state, room.game, inRoom(players).length)
});

export function addNotice(state: RoomState, text: string, now: number): RoomState {
	const n = (state.notices.at(-1)?.n ?? 0) + 1;
	return { ...state, notices: [...state.notices, { n, text, at: now } satisfies Notice].slice(-5) };
}

function setHost(state: RoomState, to: Player, why: 'left' | 'dropped' | 'given', now: number) {
	const hostChange = { n: (state.hostChange?.n ?? 0) + 1, to: to.id, why };
	return addNotice({ ...state, hostId: to.id, hostChange }, `${to.name} is the host now`, now);
}

/** Moves the room along if it is time to. Returns null if nothing is due. */
export function advance(
	room: Room,
	players: Player[],
	subs: Submission[],
	now: number,
	/** Needed only when `needsDraw` says so. */
	draw?: Draw
): Step | null {
	const step = passHost(room, players, now) ?? advanceGame(room, players, subs, now, draw);
	return step && settle(step, room.game, players);
}

/** True when the room is due a new word that no one asked for. */
export const needsDraw = (room: Room, players: Player[]) =>
	room.game === 'wolf' && redealWhy(room, players) !== null;

const backToLobby = (room: Room, why: string, now: number): Step => ({
	state: addNotice(
		{ ...room.state, phase: 'lobby', scores: {}, sheeple: null, wolf: null },
		why,
		now
	),
	phaseId: room.phaseId + 1,
	phaseEndsAt: null
});

function advanceGame(
	room: Room,
	players: Player[],
	subs: Submission[],
	now: number,
	draw?: Draw
): Step | null {
	const { phase } = room.state;
	if (phase === 'lobby' || phase === 'over' || phase === 'awards') return null;
	const { name, least } = GAMES[room.game];
	if (inRoom(players).length < least)
		return backToLobby(room, `The game ended because ${name} needs at least ${least} players`, now);
	if (room.game === 'sheeple') return advanceSheeple(room, players, subs, now);
	if (!needsDraw(room, players)) return advanceWolf(room, players, subs, now);
	if (!draw) return null;
	const step = newWord(forNextRound(room, players), players, draw as Word, now, 'skip');
	const why = redealWhy(room, players);
	if ('error' in step) return backToLobby(room, `${why}. ${step.error}`, now);
	return { ...step, state: addNotice(step.state, `${why}, so everyone gets a new word`, now) };
}

function passHost(room: Room, players: Player[], now: number): Step | null {
	const host = players.find((p) => p.id === room.state.hostId);
	const gone = !host || host.leftAt !== null;
	// After a room has been asleep, the wait starts from when someone came back.
	const missingSince = Math.max(host?.lastSeen ?? 0, room.state.awakeAt);
	if (!gone && now - missingSince < HOST_WAIT[room.state.settings.mode]) return null;
	const next = players.filter((p) => p.id !== host?.id && isConnected(p, now)).sort(byJoined)[0];
	return next ? { state: setHost(room.state, next, gone ? 'left' : 'dropped', now) } : null;
}

export type HostResult =
	| (Step & {
			remove?: string;
			/** A match whose votes should be thrown away. */
			unvote?: string;
	  })
	| { error: string };

export function applyHostAction(
	room: Room,
	players: Player[],
	subs: Submission[],
	action: HostAction,
	now: number,
	draw?: Draw
): HostResult {
	// These leave the round behind, so nothing has to wait for it.
	const at = ['skip', 'switch'].includes(action.type) ? forNextRound(room, players) : room;
	const result = hostStep(at, players, subs, action, now, draw);
	if ('error' in result) return result;
	return result.state === at.state ? { state: room.state } : { ...result, ...settle(result, room.game, players) };
}

function hostStep(
	room: Room,
	players: Player[],
	subs: Submission[],
	action: HostAction,
	now: number,
	draw?: Draw
): HostResult {
	const here = inRoom(players);
	switch (action.type) {
		case 'settings': {
			const now = room.state.settings;
			const settings = changeSettings(room.game, { ...now, ...room.state.queued }, action.changes);
			if (!settings) return { error: "That setting isn't allowed." };
			if (settings.maxPlayers < now.maxPlayers && settings.maxPlayers < here.length)
				return { error: `There are already ${here.length} players here.` };
			// Everything joins the queue. Whatever is safe now leaves it again at once.
			const queued = Object.entries(settings).filter(
				([key, value]) => JSON.stringify(value) !== JSON.stringify(now[key as keyof typeof now])
			);
			return { state: { ...room.state, queued: queued.length ? Object.fromEntries(queued) : undefined } };
		}
		case 'makeHost': {
			const to = here.find((p) => p.id === action.player);
			if (!to) return { error: 'That player has left.' };
			if (to.id === room.state.hostId) return { state: room.state };
			return { state: setHost(room.state, to, 'given', now) };
		}
		case 'remove': {
			const who = players.find((p) => p.id === action.player);
			if (!who) return { error: 'That player has already gone.' };
			if (who.id === room.state.hostId) return { error: "The host can't be removed." };
			const { [who.id]: _, ...scores } = room.state.scores;
			const { [who.id]: __, ...tally } = room.state.tally ?? {};
			return {
				state: addNotice(
					{
						...room.state,
						scores,
						tally,
						sheeple: forgetPlayer(room.state.sheeple, who.id),
						wolf: forgetInWolf(room.state.wolf, who.id)
					},
					`${who.name} was removed`,
					now
				),
				remove: who.id
			};
		}
		case 'switch': {
			const to = otherGame(room.game);
			const { used, usedThere } = room.state;
			return {
				game: to,
				state: {
					...room.state,
					phase: 'lobby',
					settings: { ...defaultsFor(to), packs: room.state.settings.packs },
					scores: {},
					sheeple: null,
					wolf: null,
					queued: undefined,
					used: usedThere,
					usedThere: used,
					movedFrom: room.game
				},
				phaseId: room.phaseId + 1,
				phaseEndsAt: null
			};
		}
		case 'awards': {
			const { phase } = room.state;
			if (!['lobby', 'over', 'result'].includes(phase)) return { state: room.state };
			if (!awardsFor(room.state, players).length) return { error: 'Nobody has won an award yet.' };
			return { state: { ...room.state, phase: 'awards', before: phase }, phaseId: room.phaseId + 1, phaseEndsAt: null };
		}
		case 'done': {
			const { phase, before, ...state } = room.state;
			if (phase !== 'awards') return { state: room.state };
			return { state: { ...state, phase: before ?? 'lobby' }, phaseId: room.phaseId + 1, phaseEndsAt: null };
		}
		case 'start': {
			if (room.state.phase !== 'lobby') return { state: room.state };
			const error = startProblem(room.game, here.length);
			if (error) return { error };
			room = { ...room, state: { ...room.state, movedFrom: null } };
		}
		// falls through
		default:
			if (room.state.phase === 'awards') return { state: room.state };
			return room.game === 'wolf'
				? wolfAction(room, players, subs, action, now, draw as Word)
				: sheepleAction(room, players, subs, action, now, draw as Question);
	}
}

/** Checks something a player sent in. Null means it came too late, and is ignored. */
/** A thumbs down for what is on screen, or taking one back. */
const readDislike = (room: Room, { phaseId, on, hint }: Record<string, unknown>) => {
	const item = dislikeItem(hint === undefined ? undefined : String(hint));
	return phaseId === room.phaseId && dislikable(room, item) ? { item, value: on === true } : null;
};

export const readSubmission = (
	room: Room,
	players: Player[],
	subs: Submission[],
	player: string,
	body: Record<string, unknown>
) =>
	body.type === 'dislike'
		? readDislike(room, body)
		: body.type === 'react'
		? body.phaseId === room.phaseId
			? readReaction(room.state.phase, subs, player, body.which)
			: null
		: room.game === 'wolf'
		? readWolfSubmission(room, players, subs, player, body)
		: readSheeple(room, subs, player, body);

/** Everything a browser receives about a room is built here, field by field. */
export function viewFor(
	room: Room,
	players: Player[],
	subs: Submission[],
	viewer: Viewer,
	now: number
): RoomView {
	const { state } = room;
	const awards = awardsFor(state, players);
	const showing = state.phase === 'awards';
	const disliked = (item: string) =>
		viewer !== 'tv' && subs.some((s) => s.player === viewer.player && s.item === item && s.value === true);
	return {
		code: room.code,
		game: room.game,
		phase: state.phase,
		phaseId: room.phaseId,
		version: room.version,
		now,
		phaseEndsAt: room.phaseEndsAt,
		settings: state.settings,
		queued: (viewer !== 'tv' && viewer.player === state.hostId && state.queued) || null,
		you: viewer === 'tv' ? null : viewer.player,
		hostId: state.hostId,
		players: inRoom(players)
			.sort(byJoined)
			.map((p) => ({
				id: p.id,
				name: p.name,
				colour: p.colour,
				connected: isConnected(p, now),
				score: state.scores[p.id] ?? null
			})),
		notices: state.notices,
		hostChange: state.hostChange,
		movedFrom: (state.phase === 'lobby' && state.movedFrom) || null,
		disliked: viewer !== 'tv' && dislikable(room) ? disliked(dislikeItem()) : null,
		dislikedHints:
			viewer !== 'tv' && state.wolf && dislikable(room)
				? hintsIn(state.wolf).filter((hint) => disliked(dislikeItem(hint)))
				: [],
		reactions: reactionsView(state.phase, subs),
		hasAwards: awards.length > 0,
		awards: showing ? awards : null,
		played: (showing && state.played) || null,
		sheeple: showing ? null : sheepleView(room, players, subs, viewer, now),
		wolf: showing ? null : wolfView(room, players, subs, viewer)
	};
}
