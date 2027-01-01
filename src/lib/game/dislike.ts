// A thumbs down for a question or word, once everyone is allowed to see it.
import type { GameId } from './settings.ts';
import type { Room } from './types.ts';

export const DISLIKE = 'dislike';

/** What a thumbs down would be for on this screen, or null where nobody can give one. */
export function dislikable({ state }: Room): { game: GameId; text: string } | null {
	if (state.sheeple && (state.phase === 'results' || state.phase === 'live'))
		return { game: 'sheeple', text: state.sheeple.question };
	if (state.wolf && state.phase === 'result') return { game: 'wolf', text: state.wolf.word };
	return null;
}
