import type { Player } from './types.ts';

export const DROPPED_AFTER = 40_000;

export const isConnected = (p: Player, now: number) =>
	p.leftAt === null && now - p.lastSeen < DROPPED_AFTER;
export const inRoom = (players: Player[]) => players.filter((p) => p.leftAt === null);
export const byJoined = (a: Player, b: Player) =>
	a.joinedAt - b.joinedAt || (a.id < b.id ? -1 : 1);
