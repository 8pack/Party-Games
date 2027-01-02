import type { RoomView } from '#lib/game/types.ts';

/** For lists of players: "Ava (You)" for your own row, "Ann (Host)" for the host, or "Ava (You · Host)" for both. Sentences just say "You" or "Ann". */
export const named =
	(view: RoomView, who: (id: string) => string) =>
	(id: string): string => {
		const me = id === view.you && view.players.find((p) => p.id === id);
		return me ? `${me.name} (${id === view.hostId ? 'You\u00a0·\u00a0Host' : 'You'})` : id === view.hostId ? `${who(id)} (Host)` : who(id);
	};
