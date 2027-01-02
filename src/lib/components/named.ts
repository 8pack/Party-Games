import type { RoomView } from '#lib/game/types.ts';

/** For lists of players: "Ava (You)" for your own row, and everyone else's name as usual. Sentences just say "You". */
export const named =
	(view: RoomView, who: (id: string) => string) =>
	(id: string): string => {
		const me = id === view.you && view.players.find((p) => p.id === id);
		return me ? `${me.name} (You)` : who(id);
	};
