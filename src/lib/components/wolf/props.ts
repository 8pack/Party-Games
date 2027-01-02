import type { RoomLink } from '#lib/client/room.svelte.ts';
import type { RoomView, WolfView } from '#lib/game/types.ts';

export interface WolfProps {
	view: RoomView;
	game: WolfView;
	link: RoomLink;
	isHost: boolean;
	/** In person rather than online. */
	live: boolean;
	/** Sends an action, and shows the problem if there is one. True if it worked. */
	act: (type: string, data?: Record<string, unknown>) => Promise<boolean>;
	who: (id: string) => string;
	/** Opens your card and notes, on phones. */
	onside: () => void;
	/** What you are typing in the chat. It is kept when the screen changes. */
	draft: { text: string };
	/** Opens "More games" in the menu. */
	onmore: () => void;
}

const join = (names: string[]) =>
	names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
/** "You, Ava and Jo", or "Nobody". */
export const people = (ids: string[], who: WolfProps['who']) => {
	const names = ids.map(who);
	return join([...names.filter((n) => n === 'You'), ...names.filter((n) => n !== 'You')]);
};
/** The same, for the middle of a sentence. */
export const peopleIn = (ids: string[], who: WolfProps['who']) =>
	people(ids, who).replace(/^You\b/, 'you');
/** Picks the word that goes with these people: "you were", "Ava was", "Ava and Jo were". */
export const was = (ids: string[], who: WolfProps['who']) =>
	ids.length > 1 || who(ids[0]) === 'You' ? 'were' : 'was';
/** Whether to explain "Missed turn". */
export const anyMissed = ({ playing, clues, gone }: WolfView) =>
	playing.some((id) => (clues[id]?.length ? clues[id].includes(null) : !gone.includes(id)));
export const hostIs = ({ view, isHost, who }: Pick<WolfProps, 'view' | 'isHost' | 'who'>) =>
	isHost ? 'You' : who(view.hostId);
