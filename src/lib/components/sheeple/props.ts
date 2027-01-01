import type { RoomLink } from '#lib/client/room.svelte.ts';
import type { RoomView, SheepleView } from '#lib/game/types.ts';

export interface RoundProps {
	view: RoomView;
	link: RoomLink;
	game: SheepleView;
	isHost: boolean;
	/** Sends an action, and shows the problem if there is one. */
	act: (type: string, data?: Record<string, unknown>) => Promise<void>;
	who: (id: string) => string;
}

export const memberList = (members: { player: string; text: string }[], who: RoundProps['who']) =>
	members.map((m) => `${who(m.player)}: ${m.text}`).join(' · ');
/** Who holds the Black Sheep now, counting what the host has just tapped in person. */
export const sheepNow = (game: SheepleView) => (game.marks ?? game).blackSheep;
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
export const hostName = (view: RoomView) =>
	view.players.find((p) => p.id === view.hostId)?.name ?? 'the host';
