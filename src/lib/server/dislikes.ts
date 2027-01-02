// Questions, words and hints that players gave a thumbs down. Kept after the room closes, without names.
import { packName, PACKS, type GameId } from '../game/settings.ts';
import { db } from './db.ts';
import { PACK_LISTS } from './packs.ts';
import { WORDS } from './schema.ts';

export interface Disliked {
	game: GameId;
	text: string;
	/** What a wolf was told about this word, when that was the bad part. */
	hint?: string;
	times: number;
	packs: string[];
}

const stillGiven = (word: string, hint: string) =>
	WORDS.some(([w, category, hints]) => w === word && (category === hint || hints.includes(hint)));

/** The most disliked first. Anything that has since been taken out of the lists is left out. */
export async function mostDisliked(): Promise<Disliked[]> {
	const { rows } = await (await db()).execute(
		'SELECT game, text, count(*) AS times FROM thumbs_down GROUP BY game, text ORDER BY times DESC, text LIMIT 500'
	);
	return rows
		.map((r) => {
			const game = r.game as GameId;
			const [text, hint] = String(r.text).split('\n');
			const packs = PACKS.filter(({ id }) => PACK_LISTS[id][game].includes(text)).map(({ id }) => packName(id));
			// Everything is in the first pack, so it's only worth naming when there's no other.
			return { game, text, hint, times: Number(r.times), packs: packs.length > 1 ? packs.slice(1) : packs };
		})
		.filter((d) => d.packs.length && (!d.hint || stillGiven(d.text, d.hint)));
}
