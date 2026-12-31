import { viewFor } from '#lib/game/engine.ts';
import { readCode } from '#lib/server/request.ts';
import { loadRoom, seatOf } from '#lib/server/rooms.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, locals }) => {
	const code = readCode(params.code);
	const snap = code ? await loadRoom(code) : null;
	const seat = snap && seatOf(snap, locals.device);
	const here = !!seat && seat.leftAt === null;
	return {
		code,
		game: snap?.room.game ?? null,
		view: snap && here ? viewFor(snap.room, snap.players, snap.subs, { player: seat.id }, Date.now()) : null,
		cameBack: !!seat && !here
	};
};
