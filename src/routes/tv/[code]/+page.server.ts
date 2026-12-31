import { viewFor } from '#lib/game/engine.ts';
import { readCode } from '#lib/server/request.ts';
import { loadRoom } from '#lib/server/rooms.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, url }) => {
	const code = readCode(params.code);
	const snap = code ? await loadRoom(code) : null;
	// Even on a player's own device, the TV gets only what everyone may see.
	return { code, host: url.host, view: snap && viewFor(snap.room, snap.players, snap.subs, 'tv', Date.now()) };
};
