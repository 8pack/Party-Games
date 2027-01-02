import type { GameId, SheepleSettings, WolfSees, WolfSettings } from './settings.ts';

export type Phase =
	| 'lobby'
	// Sheeple. Both games have a 'vote'.
	| 'answer'
	| 'match'
	| 'vote'
	| 'results'
	| 'live' // in person
	| 'tie'
	| 'over'
	| 'awards' // either game, and back again
	// Wolf in the Wool
	| 'word' // looking at your card
	| 'clue' // one player's turn
	| 'said' // a clue round is done
	| 'talk'
	| 'guess' // caught wolves guess the word
	| 'check' // the room votes on guesses that aren't exactly the word
	| 'spoken' // in person: clues out loud
	| 'point' // in person: the host counts the votes
	| 'reveal' // in person: the wolves, but not the word yet
	| 'result';

/** One row a player sent in during the current phase: an answer, a vote or a nudge. */
export interface Submission {
	player: string;
	item: string;
	value: unknown;
}

export interface Question {
	id: number;
	text: string;
	/** When a whole pack has been used, these start over. */
	forget?: number[];
}

export interface Word {
	id: number;
	word: string;
	category: string;
	/** Words a wolf can say, already shuffled. */
	wolfWords: string[];
	/** Random numbers, one per player, that decide who the wolves are. */
	dice: number[];
	forget?: number[];
}
/** What the server picks at random for a new round. */
export type Draw = Question | Word;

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
	/** The phase the chat after the game began in. It lasts through the awards, until the next game. */
	chatFrom?: number;
}

export interface WolfEnd {
	winners: { id: string; name: string }[];
	rounds: number;
}
export interface WolfGame {
	/** Different for every word this room has had, so old notes never come back. */
	deal: number;
	round: number;
	word: string;
	category: string;
	/** All the room's settings for this word, and for the one before it if there was one, to show what is new. */
	settings?: WolfSettings;
	before?: WolfSettings;
	/** The settings this word was dealt with. */
	sees: WolfSees;
	know: boolean;
	/** Missing from rounds that began before this was a setting, when it was always on. */
	redemption?: boolean;
	rounds: number;
	/** Everyone in this round, in the order they give clues. */
	playing: string[];
	names: Record<string, string>;
	wolves: string[];
	/** Each wolf's own word to say, when that setting is on. */
	given: Record<string, string>;
	clueRound: number;
	speaker: string | null;
	/** By player, one for each clue round. Null means they gave none. */
	clues: Record<string, (string | null)[]>;
	votes: Record<string, string[]>;
	/** In person: the host has hidden the word on every phone. */
	hidden: boolean;
	/** In person: each vote the host has tapped in, oldest first. */
	spoken: string[];
	out: string[];
	caught: string[];
	/** Caught wolves who guessed the word. */
	right: string[];
	guesses: Record<string, string | null>;
	/** Caught wolves whose guess was close enough for the room to vote on. */
	close?: string[];
	/** Set while the host holds that vote open. `left` is the time that was left. */
	paused?: { left: number | null } | null;
	/** Points won with this word. */
	plus: Record<string, number>;
	/** Once someone has won. People level at the top share it. */
	end?: WolfEnd | null;
	/** The phase the chat after the vote began in. It carries on until the next word. */
	chatFrom?: number;
}

/** Something that happened, shown briefly to everyone. `n` only ever goes up. */
export interface Notice {
	/** A player this isn't shown to, as it's about something they just did. */
	not?: string;
	n: number;
	text: string;
	at: number;
}

/** Things worth an award. */
export type Stat =
	| 'flock' // in the group that won wool
	| 'alone' // an answer nobody shared
	| 'black' // became the Black Sheep
	| 'wins'
	| 'away' // as a wolf
	| 'stolen' // caught, but guessed the word
	| 'sharp' // votes for a wolf
	| 'blamed'; // votes from others while innocent
export type Tally = Record<string, Partial<Record<Stat, number>>>;
export interface Award {
	title: string;
	names: string[];
	why: string;
}

export interface HostChange {
	n: number;
	to: string;
	why: 'left' | 'dropped' | 'given';
}

/** Saved as JSON in rooms.state. Everything needed to carry on with a game is here. */
/** Finished rounds, and the matches they were in. A match runs from the start of a game to its winner. */
export type Played = Partial<Record<GameId, { matches: number; rounds: number }>>;

export interface RoomState {
	phase: Phase;
	settings: SheepleSettings | WolfSettings;
	hostId: string;
	scores: Record<string, number>;
	/** How many words in a row each player has now been a wolf for. */
	wolfRuns?: Record<string, number>;
	/** Settings the host changed during a round. They start once it is safe. */
	queued?: Record<string, unknown>;
	notices: Notice[];
	hostChange: HostChange | null;
	/** When someone last came back to a room nobody was connected to. */
	awakeAt: number;
	/** Questions this room has had, so none repeats until all have been used. */
	used?: number[];
	/** The same for the other game, kept for when the room moves back. */
	usedThere?: number[];
	/** Set while the lobby is fresh from the other game. */
	movedFrom?: GameId | null;
	sheeple?: SheepleGame | null;
	wolf?: WolfGame | null;
	/** By player, since the room opened. It outlasts each game. */
	tally?: Tally;
	/** How much of each game this room has played. Like the tally, it outlasts each game. */
	played?: Played;
	/** Where the awards were opened from, to go back to. */
	before?: Phase;
}

/** What a rule returns: the new state, and the new phase when it changes. */
export interface Step {
	state: RoomState;
	/** Set when the room moves to the other game. */
	game?: GameId;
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

export interface ChatLine {
	id: string;
	player: string;
	text: string;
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
	/** Once the game is over, online only. */
	chat: ChatLine[] | null;
}

export type WolfCard =
	| { role: 'sheep'; word: string; category: string }
	| {
			role: 'wolf';
			/** Only what the settings allow. */
			category?: string;
			hint?: string;
			others?: string[];
	  };

export interface WolfView {
	deal: number;
	round: number;
	rounds: number;
	/** How many wolves there are. Everyone knows this. */
	wolfCount: number;
	know: boolean;
	redemption: boolean;
	/** "Points to win: 6": what is new for this word, or after a round, for the next one. */
	news: string[];
	/** What kind of help the wolves get. Everyone knows this too, but not what it says. */
	sees: WolfSees;
	playing: string[];
	/** Who of them has left since. */
	gone: string[];
	names: Record<string, string>;
	/** Your own card. Null when you aren't in this round, or the host has hidden it. */
	card: WolfCard | null;
	hidden: boolean;
	clueRound: number;
	speaker: string | null;
	clues: Record<string, (string | null)[]>;
	/** How often this speaker has been baaed at. Null when nobody is speaking. */
	baas: number | null;
	/** Who has tapped "I'm ready". */
	ready: string[] | null;
	/** Null when you can't chat now, and always on a TV. */
	chat: ChatLine[] | null;
	/** Online voting: who is in, and only your own vote. */
	voting: { voted: string[]; mine: string[] | null } | null;
	guessing: { caught: string[]; done: string[]; mine: string | null } | null;
	/** While voting on guesses that aren't exactly the word. Nobody votes on their own. */
	checking: {
		word: string;
		guesses: { id: string; text: string; yes: number; no: number; mine: boolean | null }[];
		paused: { left: number | null } | null;
	} | null;
	/** In person: the votes called out so far. */
	counts: { by: Record<string, number>; total: number; most: number } | null;
	reveal: { wolves: string[]; out: string[]; caught: string[]; right: string[]; voted: boolean } | null;
	/** On the result: whether someone has now won the game. */
	won: boolean;
	end: WolfEnd | null;
	result: {
		word: string;
		/** What helped the wolves: the category, a hint each, or both. Null when they had nothing. */
		told: { category?: string; hints?: Record<string, string> } | null;
		votes: Record<string, string[]>;
		guesses: Record<string, string | null>;
		close: string[];
		plus: Record<string, number>;
	} | null;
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
	/** Host only: changes that are waiting for the round, or the game, to end. */
	queued: Record<string, unknown> | null;
	you: string | null;
	hostId: string;
	players: { id: string; name: string; colour: number; connected: boolean; score: number | null }[];
	notices: Notice[];
	hostChange: HostChange | null;
	movedFrom: GameId | null;
	/** Whether you gave this question or word a thumbs down. Null where nobody can. */
	disliked: boolean | null;
	/** The wolves' hints, or the category, that you gave a thumbs down. */
	dislikedHints: string[];
	/** How many of each reaction this screen has had. Null where nobody can react. */
	reactions: number[] | null;
	/** True once someone has earned an award. */
	hasAwards: boolean;
	awards: Award[] | null;
	/** Goes with the awards. */
	played: Played | null;
	sheeple: SheepleView | null;
	wolf: WolfView | null;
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
	/** Wolf in person: a vote called out, and whether a caught wolf guessed the word. */
	| { type: 'addVote'; player: string }
	| { type: 'gotIt'; player: string; on: boolean }
	| { type: PlainAction };

/** Host actions that need nothing else. */
export const PLAIN_ACTIONS = [
	'start', // the game, from the lobby
	'goOn', // stop waiting for answers, or start the next step of a Wolf round
	'toVote',
	'editMatches',
	'closeVote',
	'pause',
	'resume',
	'next', // after the results or the tie screen
	'hide', // Wolf in person: the word, on every phone
	'show',
	'undoVote',
	'showWord',
	'skip',
	'switch', // take everyone to the other game
	'end',
	'again', // back to the lobby
	'awards',
	'done' // with the awards
] as const;
export type PlainAction = (typeof PLAIN_ACTIONS)[number];
