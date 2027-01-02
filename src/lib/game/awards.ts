// What each player has done in this room, across both games, and the awards it earns them.
import type { Award, Player, RoomState, Stat, Tally } from './types.ts';

/** Adds to people's counts. `gains` gives each player the things that just happened to them. */
export function count(tally: Tally | undefined, gains: Record<string, Partial<Record<Stat, number>>>): Tally {
	const next = { ...tally };
	for (const [id, more] of Object.entries(gains)) {
		const mine = { ...next[id] };
		for (const [stat, n] of Object.entries(more) as [Stat, number][]) if (n) mine[stat] = (mine[stat] ?? 0) + n;
		next[id] = mine;
	}
	return next;
}

const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
/** In the order they are read out, so the best come last. */
const AWARDS: { stat: Stat; title: string; why: (n: number) => string }[] = [
	{ stat: 'blamed', title: 'Most suspicious', why: (n) => `Got ${n} ${n === 1 ? 'vote' : 'votes'} while innocent` },
	{ stat: 'alone', title: 'One of a kind', why: (n) => `Gave an answer nobody else did ${times(n)}` },
	{ stat: 'black', title: 'Most often the Black Sheep', why: (n) => `Became the Black Sheep ${times(n)}` },
	{ stat: 'flock', title: 'Most sheepish', why: (n) => `Went with the flock ${times(n)}` },
	{ stat: 'sharp', title: 'Best detective', why: (n) => `Voted for a wolf ${times(n)}` },
	{ stat: 'stolen', title: 'Word thief', why: (n) => `Caught, but guessed the word ${times(n)}` },
	{ stat: 'away', title: 'Best liar', why: (n) => `Got away as the wolf ${times(n)}` },
	{ stat: 'wins', title: 'Top of the flock', why: (n) => `Won a whole game ${times(n)}` }
];
/** When more people than this are level, it isn't much of an award. */
const MOST_SHARING = 3;

export function awardsFor({ tally = {} }: RoomState, players: Player[]): Award[] {
	return AWARDS.flatMap(({ stat, title, why }) => {
		const most = Math.max(0, ...players.map((p) => tally[p.id]?.[stat] ?? 0));
		const best = players.filter((p) => most && tally[p.id]?.[stat] === most);
		if (!best.length || best.length > MOST_SHARING) return [];
		return [{ title, names: best.map((p) => p.name), why: why(most) }];
	});
}
