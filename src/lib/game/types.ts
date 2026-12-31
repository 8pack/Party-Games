import type { GameId, SheepleSettings, WolfSettings } from './settings.ts';

export type Phase = 'lobby';

/** Something that happened, shown briefly to everyone. `n` only ever goes up. */
export interface Notice {
	n: number;
	text: string;
	at: number;
}

export interface HostChange {
	n: number;
	to: string;
	why: 'left' | 'dropped' | 'given';
}

/** Saved as JSON in rooms.state. Everything needed to carry on with a game is here. */
export interface RoomState {
	phase: Phase;
	settings: SheepleSettings | WolfSettings;
	hostId: string;
	scores: Record<string, number>;
	notices: Notice[];
	hostChange: HostChange | null;
	/** When someone last came back to a room nobody was connected to. */
	awakeAt: number;
}

export interface Room {
	code: string;
	game: GameId;
	state: RoomState;
	phaseId: number;
	rev: number;
	version: number;
	phaseEndsAt: number | null;
	lastActionAt: number;
	createdAt: number;
}

export interface Player {
	id: string;
	name: string;
	colour: number;
	deviceHash: string;
	joinedAt: number;
	lastSeen: number;
	leftAt: number | null;
}

export type Viewer = { player: string } | 'tv';

/** Exactly what one screen may see. */
export interface RoomView {
	code: string;
	game: GameId;
	phase: Phase;
	phaseId: number;
	version: number;
	now: number;
	phaseEndsAt: number | null;
	settings: SheepleSettings | WolfSettings;
	you: string | null;
	hostId: string;
	players: { id: string; name: string; colour: number; connected: boolean; score: number }[];
	notices: Notice[];
	hostChange: HostChange | null;
}

export type GoneReason = 'moved' | 'removed' | 'closed' | 'left';
export interface Gone {
	reason: GoneReason;
	game?: GameId;
	name?: string;
}

export type HostAction =
	| { type: 'settings'; changes: unknown }
	| { type: 'makeHost'; player: string }
	| { type: 'remove'; player: string };
