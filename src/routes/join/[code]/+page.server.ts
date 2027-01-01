import { redirect } from '@sveltejs/kit';
import { readCode } from '#lib/server/request.ts';
import { coloursTaken, loadRoom, seatOf } from '#lib/server/rooms.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, locals }) => {
	const code = readCode(params.code);
	const snap = code ? await loadRoom(code) : null;
	if (snap && seatOf(snap, locals.device)) redirect(303, `/room/${code}`);
	return { code, game: snap?.room.game ?? null, colours: snap ? coloursTaken(snap.players) : [] };
};
