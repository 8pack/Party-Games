import type { RoomLink } from '#lib/client/room.svelte.ts';
import type { RoomView, SheepleView } from '#lib/game/types.ts';

export interface RoundProps {
	view: RoomView;
	link: RoomLink;
	game: SheepleView;
	isHost: boolean;
	/** Sends an action, and shows the problem if there is one. True if it worked. */
	act: (type: string, data?: Record<string, unknown>) => Promise<boolean>;
	who: (id: string) => string;
}

/** Who holds the Black Sheep now, counting what the host has just tapped in person. */
export const sheepNow = (game: SheepleView) => (game.marks ?? game).blackSheep;
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
export const hostName = (view: RoomView) =>
	view.players.find((p) => p.id === view.hostId)?.name ?? 'the host';
