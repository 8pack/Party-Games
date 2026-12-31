// The rules. Plain TypeScript: no database, no Svelte, no clock of its own.
import { changeSettings, GAMES, startProblem } from './settings.ts';
import { byJoined, inRoom, isConnected } from './players.ts';
import { advanceSheeple, forgetPlayer, sheepleAction, sheepleView } from './sheeple.ts';
import type {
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
	Viewer
} from './types.ts';

export const HOST_WAIT = { online: 60_000, live: 5 * 60_000 };

/** Settings can change here, but not in the middle of a round. */
export const betweenRounds = (phase: Phase) => ['lobby', 'results', 'tie', 'over'].includes(phase);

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
	now: number
): Step | null {
	return passHost(room, players, now) ?? advanceGame(room, players, subs, now);
}

function advanceGame(room: Room, players: Player[], subs: Submission[], now: number): Step | null {
	const { phase } = room.state;
	if (phase === 'lobby' || phase === 'over') return null;
	const { name, least } = GAMES[room.game];
	if (inRoom(players).length < least) {
		const text = `The game ended because ${name} needs at least ${least} players`;
		return {
			state: addNotice({ ...room.state, phase: 'lobby', scores: {}, sheeple: null }, text, now),
			phaseId: room.phaseId + 1,
			phaseEndsAt: null
		};
	}
	return room.game === 'sheeple' ? advanceSheeple(room, players, subs, now) : null;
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
	question?: Question
): HostResult {
	const here = inRoom(players);
	switch (action.type) {
		case 'settings': {
			const settings = changeSettings(room.game, room.state.settings, action.changes);
			if (!settings) return { error: "That setting isn't allowed." };
			if (!betweenRounds(room.state.phase))
				return { error: 'Game settings can change once this round is over.' };
			if (room.state.phase !== 'lobby' && settings.mode !== room.state.settings.mode)
				return { error: 'End this game first to change how you play.' };
			if (settings.maxPlayers < room.state.settings.maxPlayers && settings.maxPlayers < here.length)
				return { error: `There are already ${here.length} players here.` };
			return { state: { ...room.state, settings } };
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
			return {
				state: addNotice(
					{ ...room.state, scores, sheeple: forgetPlayer(room.state.sheeple, who.id) },
					`${who.name} was removed`,
					now
				),
				remove: who.id
			};
		}
		case 'start': {
			if (room.state.phase !== 'lobby') return { state: room.state };
			const error =
				startProblem(room.game, room.state.settings, here.length) ??
				notReady(room.game, room.state.settings.mode);
			if (error) return { error };
		}
		// falls through
		default:
			if (room.game !== 'sheeple') return { error: 'Unknown action.' };
			return sheepleAction(room, players, subs, action, now, question);
	}
}

/** Parts of the plan that aren't built yet. */
export function notReady(game: Room['game'], mode: RoomState['settings']['mode']): string | null {
	if (game === 'wolf') return "Wolf in the Wool rounds aren't ready yet.";
	return mode === 'live' ? "In-person games aren't ready yet. Switch to Online to play." : null;
}

/** Everything a browser receives about a room is built here, field by field. */
export function viewFor(
	room: Room,
	players: Player[],
	subs: Submission[],
	viewer: Viewer,
	now: number
): RoomView {
	const { state } = room;
	return {
		code: room.code,
		game: room.game,
		phase: state.phase,
		phaseId: room.phaseId,
		version: room.version,
		now,
		phaseEndsAt: room.phaseEndsAt,
		settings: state.settings,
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
		sheeple: sheepleView(room, players, subs, viewer)
	};
}
