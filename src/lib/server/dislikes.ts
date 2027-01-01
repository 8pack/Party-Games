// Questions and words that players gave a thumbs down. Kept after the room closes, without names.
import { packName, PACKS, type GameId } from '../game/settings.ts';
import { db } from './db.ts';
import { PACK_LISTS } from './packs.ts';

export interface Disliked {
	game: GameId;
	text: string;
	times: number;
	packs: string[];
}

/** The most disliked first. Anything that has since been taken out of the lists is left out. */
export async function mostDisliked(): Promise<Disliked[]> {
	const { rows } = await (await db()).execute(
		'SELECT game, text, count(*) AS times FROM thumbs_down GROUP BY game, text ORDER BY times DESC, text LIMIT 500'
	);
	return rows
		.map((r) => {
			const game = r.game as GameId;
			const text = String(r.text);
			const packs = PACKS.filter(({ id }) => PACK_LISTS[id][game].includes(text)).map(({ id }) => packName(id));
			// Everything is in the first pack, so it's only worth naming when there's no other.
			return { game, text, times: Number(r.times), packs: packs.length > 1 ? packs.slice(1) : packs };
		})
		.filter((d) => d.packs.length);
}
