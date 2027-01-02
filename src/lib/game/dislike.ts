// A thumbs down for a question, a word or a wolf's hint, once everyone is allowed to see it.
import type { GameId } from './settings.ts';
import type { Room } from './types.ts';
import { hintsIn } from './wolf.ts';

const DISLIKE = 'dislike';
/** How one is saved: for what was asked, or for one of the hints that went with it. */
export const dislikeItem = (hint?: string) => (hint === undefined ? DISLIKE : `${DISLIKE}:${hint}`);
export const isDislike = (item: string) => item === DISLIKE || item.startsWith(`${DISLIKE}:`);

/** What this thumbs down would be for on this screen, or null where nobody can give it. A hint goes on a second line, under its word. */
export function dislikable({ state }: Room, item = DISLIKE): { game: GameId; text: string } | null {
	const hint = item === DISLIKE ? undefined : item.slice(DISLIKE.length + 1);
	if (state.wolf && state.phase === 'result') {
		const { word } = state.wolf;
		if (hint === undefined) return { game: 'wolf', text: word };
		return hintsIn(state.wolf).includes(hint) ? { game: 'wolf', text: `${word}\n${hint}` } : null;
	}
	if (hint === undefined && state.sheeple && (state.phase === 'results' || state.phase === 'live'))
		return { game: 'sheeple', text: state.sheeple.question };
	return null;
}
