// Settings that change while a room is open, and telling everyone about it.
import { changedSettings, changeSettings, type GameId } from './settings.ts';
import type { Notice, RoomState } from './types.ts';

/** A short message for everyone in the room, or for everyone but one player. */
export function addNotice(state: RoomState, text: string, now: number, not?: string): RoomState {
	const n = (state.notices.at(-1)?.n ?? 0) + 1;
	const notice: Notice = { n, text, at: now, ...(not && { not }) };
	return { ...state, notices: [...state.notices, notice].slice(-5) };
}

/**
 * Puts queued settings in place without a word. How you play can only change in the lobby, so that may have to wait
 * longer.
 */
export function applyQueued(state: RoomState, game: GameId, here: number): RoomState {
	const { queued, ...rest } = state;
	if (!queued) return state;
	const { mode, ...others } = queued;
	const wait = mode !== undefined && state.phase !== 'lobby';
	if (wait && !Object.keys(others).length) return state;
	const wanted = changeSettings(game, state.settings, wait ? others : queued) ?? state.settings;
	// More people may have joined since.
	const maxPlayers = Math.max(wanted.maxPlayers, Math.min(here, state.settings.maxPlayers));
	return { ...rest, settings: { ...wanted, maxPlayers }, ...(wait ? { queued: { mode } } : {}) };
}

/** As many as fit in a message on a phone. */
const MOST_LISTED = 3;

/** The same, with a message that says what changed. `not` is a host who has just made the change, and so doesn't need telling. */
export function useQueued(state: RoomState, game: GameId, here: number, now: number, not?: string): RoomState {
	const next = applyQueued(state, game, here);
	const list = changedSettings(game, state.settings, next.settings);
	if (!list.length) return next;
	const more = list.length - MOST_LISTED;
	const text = [...list.slice(0, MOST_LISTED), ...(more > 0 ? [`${more} more`] : [])].join(' · ');
	return addNotice(next, `New settings · ${text}`, now, not);
}
