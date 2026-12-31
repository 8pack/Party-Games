import type { GameId, SheepleSettings, WolfSettings } from './settings.ts';

export type Phase = 'lobby' | 'answer' | 'match' | 'vote' | 'results' | 'live' | 'tie' | 'over';

/** One row a player sent in during the current phase: an answer, a vote or a nudge. */
export interface Submission {
	player: string;
	item: string;
	value: unknown;
}

export interface Question {
	id: number;
	text: string;
	/** True when every question has been used and they start over. */
	again?: boolean;
}

export interface Answer {
	player: string;
	text: string;
}

/** Two different answers the host says are the same. `a` is the more common one. */
export interface Merge {
	id: string;
	a: string;
	b: string;
}

export interface Group {
	/** The answer that stands for the group, tidied for comparing. */
	key: string;
	label: string;
	members: Answer[];
}

export interface SheepleResult {
	/** Biggest first. */
	groups: Group[];
	/** The key of the group that won wool, if one did. */
	won: string | null;
	/** Whoever became the Black Sheep this round. */
	loner: string | null;
	votedDown: string[];
}

export interface Marks {
	won: string[];
	blackSheep: string | null;
}

export interface SheepleGame {
	round: number;
	question: string;
	shepherd: string;
	tiebreak: boolean;
	/** Who is in this round. Everyone else waits for the next one. */
	playing: string[];
	blackSheep: string | null;
	/** Empty until answering ends. Blank answers are left out. */
	answers: Answer[];
	merges: Merge[];
	/** Typo suggestions the host turned down. */
	apart: string[];
	/** Votes kept when the host goes back to edit matches: match, then player. */
	votes: Record<string, Record<string, boolean>>;
	/** Set while the host holds the vote open. `left` is the time that was left, if there was a timer. */
	paused?: { left: number | null } | null;
	/** In person: what the host has tapped for this question. It counts from the next one. */
	marks?: Marks | null;
	result: SheepleResult | null;
	end: { winner: { id: string; name: string } | null; rounds: number } | null;
}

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
	/** Questions this room has had, so none repeats until all have been used. */
	used?: number[];
	sheeple?: SheepleGame | null;
}

/** What a rule returns: the new state, and the new phase when it changes. */
export interface Step {
	state: RoomState;
	phaseId?: number;
	phaseEndsAt?: number | null;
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

export interface MatchView {
	id: string;
	from: string;
	to: string;
	/** The group it joins, to list it under. */
	group: string;
	yes: number;
	no: number;
	mine: boolean | null;
}

export interface SheepleView {
	round: number;
	question: string;
	shepherd: string;
	tiebreak: boolean;
	playing: string[];
	blackSheep: string | null;
	/** While answering: who is in, and only your own answer. */
	answering: { locked: string[]; mine: { text: string; locked: boolean } | null; baas: number } | null;
	/** While matching and voting. */
	board: {
		groups: (Group & { same: boolean })[];
		matches: MatchView[];
		/** Host only. */
		typos: { id: string; a: string; b: string; from: string; to: string }[];
		blank: string[];
	} | null;
	/** While voting: how many voters there are, and how many must agree to end it early. */
	voting: { voters: number; need: number | null; paused: { left: number | null } | null } | null;
	/** In person only. */
	marks: Marks | null;
	result: SheepleResult | null;
	/** Whether the game is won or level, once a round has been scored. */
	standing: Standing;
	names: Record<string, string>;
	end: SheepleGame['end'];
}

export type Standing = { winner: string } | { tie: string[] } | null;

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
	players: { id: string; name: string; colour: number; connected: boolean; score: number | null }[];
	notices: Notice[];
	hostChange: HostChange | null;
	sheeple: SheepleView | null;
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
	| { type: 'remove'; player: string }
	| { type: 'match'; a: string; b: string }
	| { type: 'undo' | 'apart'; id: string }
	/** In person: who won wool, and who is the Black Sheep. */
	| { type: 'wool' | 'sheep'; player: string; on: boolean }
	| { type: PlainAction };

/** Host actions that need nothing else. */
export const PLAIN_ACTIONS = [
	'start', // the game, from the lobby
	'goOn', // stop waiting for answers
	'toVote',
	'editMatches',
	'closeVote',
	'pause',
	'resume',
	'next', // after the results or the tie screen
	'skip',
	'end',
	'again' // back to the lobby
] as const;
export type PlainAction = (typeof PLAIN_ACTIONS)[number];
