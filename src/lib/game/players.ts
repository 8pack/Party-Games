import type { Player } from './types.ts';

export const DROPPED_AFTER = 40_000;

export const isConnected = (p: Player, now: number) =>
	p.leftAt === null && now - p.lastSeen < DROPPED_AFTER;
export const inRoom = (players: Player[]) => players.filter((p) => p.leftAt === null);
/** Scores for a new round: late joiners start level with whoever is in last place. People who left keep theirs. */
export function levelScores(old: Record<string, number>, here: Player[]): Record<string, number> {
	const known = here.flatMap((p) => old[p.id] ?? []);
	const lowest = known.length ? Math.min(...known) : 0;
	return { ...old, ...Object.fromEntries(here.map((p) => [p.id, old[p.id] ?? lowest])) };
}
/** Whose turn it is to go first: along one place each round, or the same person again if it's a redo. */
export function nextInTurn(players: Player[], ready: Player[], last: string | undefined, redo: boolean) {
	const before = players.find((p) => p.id === last);
	if (redo && before && ready.includes(before)) return before;
	return (before && ready.find((p) => p !== before && byJoined(p, before) > 0)) ?? ready[0];
}
/** The ids a room has had, with this one added. A pack that ran out starts over. */
export const nowUsed = (used: number[] = [], { id, forget = [] }: { id: number; forget?: number[] }) => [
	...used.filter((old) => !forget.includes(old)),
	id
];
export const byJoined = (a: Player, b: Player) =>
	a.joinedAt - b.joinedAt || (a.id < b.id ? -1 : 1);
