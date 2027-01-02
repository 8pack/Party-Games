// Room settings for both games: defaults, ranges and checks. Shared by server and browser.

export type GameId = 'sheeple' | 'wolf';
export type Mode = 'online' | 'live';
/** What the questions or words are about. */
export type PackId = 'mixed' | 'food' | 'screen' | 'caribbean' | 'family' | 'adults';
export type WolfSees = 'nothing' | 'category' | 'hint' | 'both';

export interface SheepleSettings {
	mode: Mode;
	/** At least one. Each round takes its question or word from any of them. */
	packs: PackId[];
	maxPlayers: number;
	goal: number;
	answerTime: number;
	/** Seconds to vote on each proposed match. */
	matchTime: number;
	/** Ends the vote early once 75% agree on every match. */
	matchMajority: boolean;
}

export interface WolfSettings {
	mode: Mode;
	/** At least one. Each round takes its question or word from any of them. */
	packs: PackId[];
	maxPlayers: number;
	wolves: number;
	wolvesKnow: boolean;
	sees: WolfSees;
	rounds: number;
	clueTime: number;
	/** Seconds before the next clue round, or the talk, starts by itself. 0 waits for the host. */
	breakTime: number;
	talkTime: number;
	voteTime: number;
	keepScore: boolean;
	/** Points that end the game. 0 plays on until the host ends it. Missing from rooms that began before this was a setting. */
	goal?: number;
	/** Caught wolves get one guess at the word, for a point. */
	redemption: boolean;
}

export const MAX_PLAYERS = 20;
export const GAMES = {
	sheeple: { name: 'Sheeple', about: 'Give the answer most people give.', least: 4 },
	wolf: {
		name: 'Wolf in the Wool',
		about: "Find the player who doesn't know the word.",
		least: 3
	}
} as const;

export const PACKS: { id: PackId; name: string; about: string }[] = [
	{ id: 'mixed', name: 'A bit of everything', about: 'Every pack in one, adult ones too' },
	{ id: 'food', name: 'Food and drink', about: 'Meals, snacks and the kitchen' },
	{ id: 'screen', name: 'Films and stories', about: 'Heroes, villains and magic' },
	{ id: 'caribbean', name: 'Caribbean', about: 'Island food, music and life' },
	{ id: 'family', name: 'Family', about: 'Fine for children too' },
	{ id: 'adults', name: 'Adults only', about: 'Dating, drinks and bad decisions' }
];
export const packName = (id: PackId) => PACKS.find((p) => p.id === id)!.name;
/** The packs after tapping one. "A bit of everything" is always on its own, and comes back when nothing else is left. */
export function tapPack(now: PackId[], id: PackId): PackId[] {
	if (id === 'mixed') return ['mixed'];
	const rest = now.filter((p) => p !== 'mixed' && p !== id);
	const next = now.includes(id) ? rest : [...rest, id];
	return next.length ? next : ['mixed'];
}

/** "Caribbean + Family", or "3 packs" when there are too many to list. */
export const packNames = (ids: PackId[]) =>
	ids.length > 2
		? `${ids.length} packs`
		: PACKS.filter((p) => ids.includes(p.id))
				.map((p) => p.name)
				.join(' + ');

export const otherGame = (game: GameId): GameId => (game === 'wolf' ? 'sheeple' : 'wolf');
export const isGame = (value: unknown): value is GameId => value === 'sheeple' || value === 'wolf';

// 0 means the timer is off.
export const ANSWER_TIMES = [0, 15, 20, 30, 45, 60, 90, 120];
export const MATCH_TIMES = [0, 5, 10, 15, 20, 30, 45, 60];
export const BREAK_TIMES = [0, 5, 10, 15, 20, 30, 45, 60];
export const WOLF_TIMES = [0, 10, 15, 20, 30, 45, 60, 90, 120, 180];
export const GOAL = { min: 5, max: 15 };
export const WOLF_GOALS = [0, 4, 6, 8, 10, 12, 15, 20];
export const CLUE_ROUNDS = { min: 1, max: 5 };
export const SEES: WolfSees[] = ['nothing', 'category', 'hint', 'both'];
export const SEES_NAMES: Record<WolfSees, string> = {
	nothing: 'None',
	category: 'Category',
	hint: 'Hint',
	both: 'Category + hint'
};
/** What every player is told about this setting: "Wolf help: category + hint". */
export const wolfHelp = (sees: WolfSees) => `Wolf help: ${SEES_NAMES[sees].toLowerCase()}`;

export const defaultSheeple = (): SheepleSettings => ({
	mode: 'online',
	packs: ['mixed'],
	maxPlayers: 20,
	goal: 8,
	answerTime: 45,
	matchTime: 10,
	matchMajority: true
});

export const defaultWolf = (): WolfSettings => ({
	mode: 'online',
	packs: ['mixed'],
	maxPlayers: 20,
	wolves: 1,
	wolvesKnow: true,
	sees: 'category',
	rounds: 2,
	clueTime: 30,
	breakTime: 10,
	talkTime: 60,
	voteTime: 60,
	keepScore: true,
	goal: 8,
	redemption: true
});

/** The points that win a Wolf game, or 0 when it has no winner. */
export const wolfGoal = (s: WolfSettings) => (s.mode === 'online' || s.keepScore ? (s.goal ?? 0) : 0);

export const defaultsFor = (game: GameId) => (game === 'wolf' ? defaultWolf() : defaultSheeple());

/** At most 1 wolf for every 5 players, but always one. */
export const mostWolves = (players: number) => Math.max(1, Math.floor(players / 5));
/** How many wolves a round gets: what the host picked, or fewer in a small room. */
export const wolvesFor = (wolves: number, players: number) => Math.min(wolves, mostWolves(players));

/** Longest a Wolf round can take, in minutes, or null when a timer it depends on is off. */
export function longestRound(s: WolfSettings, players: number): number | null {
	if (!s.clueTime || !s.voteTime || !s.breakTime) return null;
	return Math.ceil((s.rounds * (players * s.clueTime + s.breakTime) + s.talkTime + s.voteTime + (s.redemption ? 30 + 10 * s.wolves : 0)) / 60);
}

export const timeText = (s: number) =>
	!s ? 'Off' : s < 60 ? `${s}s` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** What each setting is called on the settings screen. */
const NAMES: Record<string, string> = {
	mode: "How you're playing",
	packs: 'Theme packs',
	maxPlayers: 'Most players',
	goal: 'Points to win',
	answerTime: 'Time to answer',
	matchTime: 'Time to vote',
	matchMajority: 'End the vote at 75%',
	wolves: 'Wolves',
	wolvesKnow: 'Wolves know each other',
	sees: 'Wolf help',
	rounds: 'Clue rounds',
	clueTime: 'Time per clue',
	breakTime: 'Time between clue rounds',
	talkTime: 'Time to talk',
	voteTime: 'Time to vote',
	keepScore: 'Keep score',
	redemption: 'Wolf redemption'
};
function valueText(key: string, value: unknown): string {
	if (key === 'mode') return value === 'live' ? 'in person' : 'online';
	if (key === 'packs') return packNames(value as PackId[]);
	if (key === 'sees') return SEES_NAMES[value as WolfSees].toLowerCase();
	if (key.endsWith('Time')) return timeText(value as number).toLowerCase();
	if (typeof value === 'boolean') return value ? 'on' : 'off';
	return value ? String(value) : 'off';
}
/** "Points to win: 5", for each setting that is different. */
export const changedSettings = (
	game: GameId,
	before: SheepleSettings | WolfSettings,
	after: SheepleSettings | WolfSettings
): string[] =>
	Object.entries(after)
		.filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(before[key as keyof typeof before]))
		.map(([key, value]) => `${key === 'goal' && game === 'sheeple' ? 'Wool to win' : NAMES[key]}: ${valueText(key, value)}`);

const whole = (min: number, max: number) => (v: unknown) =>
	Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
const oneOf = (list: readonly unknown[]) => (v: unknown) => list.includes(v);
const yesNo = (v: unknown) => typeof v === 'boolean';
const mode = oneOf(['online', 'live']);
const packs = (v: unknown) =>
	Array.isArray(v) &&
	v.length > 0 &&
	(v.length === 1 || !v.includes('mixed')) &&
	new Set(v).size === v.length &&
	v.every(oneOf(PACKS.map((p) => p.id)));

const CHECKS: Record<GameId, Record<string, (v: unknown) => boolean>> = {
	sheeple: {
		mode,
		packs,
		maxPlayers: whole(GAMES.sheeple.least, MAX_PLAYERS),
		goal: whole(GOAL.min, GOAL.max),
		answerTime: oneOf(ANSWER_TIMES),
		matchTime: oneOf(MATCH_TIMES),
		matchMajority: yesNo
	},
	wolf: {
		mode,
		packs,
		maxPlayers: whole(GAMES.wolf.least, MAX_PLAYERS),
		wolves: whole(1, mostWolves(MAX_PLAYERS)),
		wolvesKnow: yesNo,
		sees: oneOf(SEES),
		rounds: whole(CLUE_ROUNDS.min, CLUE_ROUNDS.max),
		clueTime: oneOf(WOLF_TIMES),
		breakTime: oneOf(BREAK_TIMES),
		talkTime: oneOf(WOLF_TIMES),
		voteTime: oneOf(WOLF_TIMES),
		keepScore: yesNo,
		goal: oneOf(WOLF_GOALS),
		redemption: yesNo
	}
};

/** Returns the settings with the changes applied, or null if any change isn't allowed. */
export function changeSettings<T extends SheepleSettings | WolfSettings>(
	game: GameId,
	now: T,
	changes: unknown
): T | null {
	if (!changes || typeof changes !== 'object' || Array.isArray(changes)) return null;
	for (const [key, value] of Object.entries(changes)) {
		if (!Object.hasOwn(CHECKS[game], key) || !CHECKS[game][key](value)) return null;
	}
	return { ...now, ...changes };
}

/** "Waiting for 2 more players", or null when there are enough. */
export function waitingFor(game: GameId, players: number): string | null {
	const short = GAMES[game].least - players;
	return short > 0 ? `Waiting for ${short} more ${short === 1 ? 'player' : 'players'}` : null;
}

/** Why the game can't start yet, or null when it can. */
export function startProblem(
	game: GameId,
	players: number
): string | null {
	const { name, least } = GAMES[game];
	return players < least ? `${name} needs at least ${least} players.` : null;
}
