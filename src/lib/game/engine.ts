// The rules. Plain TypeScript: no database, no Svelte, no clock of its own.
import { changeSettings } from './settings.ts';
import type { HostAction, Notice, Player, Room, RoomState, RoomView, Viewer } from './types.ts';

export const DROPPED_AFTER = 40_000;
export const HOST_WAIT = { online: 60_000, live: 5 * 60_000 };

export const isConnected = (p: Player, now: number) =>
	p.leftAt === null && now - p.lastSeen < DROPPED_AFTER;
export const inRoom = (players: Player[]) => players.filter((p) => p.leftAt === null);
const byJoined = (a: Player, b: Player) => a.joinedAt - b.joinedAt || (a.id < b.id ? -1 : 1);

export function addNotice(state: RoomState, text: string, now: number): RoomState {
	const n = (state.notices.at(-1)?.n ?? 0) + 1;
	return { ...state, notices: [...state.notices, { n, text, at: now } satisfies Notice].slice(-5) };
}

function setHost(state: RoomState, to: Player, why: 'left' | 'dropped' | 'given', now: number) {
	const hostChange = { n: (state.hostChange?.n ?? 0) + 1, to: to.id, why };
	return addNotice({ ...state, hostId: to.id, hostChange }, `${to.name} is the host now`, now);
}

/** Moves the room along if it is time to. Returns the new state, or null if nothing is due. */
export function advance(room: Room, players: Player[], now: number): RoomState | null {
	const host = players.find((p) => p.id === room.state.hostId);
	const gone = !host || host.leftAt !== null;
	// After a room has been asleep, the wait starts from when someone came back.
	const missingSince = Math.max(host?.lastSeen ?? 0, room.state.awakeAt);
	if (!gone && now - missingSince < HOST_WAIT[room.state.settings.mode]) return null;
	const next = players.filter((p) => p.id !== host?.id && isConnected(p, now)).sort(byJoined)[0];
	return next ? setHost(room.state, next, gone ? 'left' : 'dropped', now) : null;
}

export type HostResult = { state: RoomState; remove?: string } | { error: string };

export function applyHostAction(
	room: Room,
	players: Player[],
	action: HostAction,
	now: number
): HostResult {
	const here = inRoom(players);
	switch (action.type) {
		case 'settings': {
			const settings = changeSettings(room.game, room.state.settings, action.changes);
			if (!settings) return { error: "That setting isn't allowed." };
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
				state: addNotice({ ...room.state, scores }, `${who.name} was removed`, now),
				remove: who.id
			};
		}
	}
}

/** Everything a browser receives about a room is built here, field by field. */
export function viewFor(room: Room, players: Player[], viewer: Viewer, now: number): RoomView {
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
				score: state.scores[p.id] ?? 0
			})),
		notices: state.notices,
		hostChange: state.hostChange
	};
}
