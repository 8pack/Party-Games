import { mostDisliked } from '#lib/server/dislikes.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async () => ({ list: await mostDisliked() });
