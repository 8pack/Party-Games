// What the join form needs to know about a code.
import { inRoom } from '#lib/game/players.ts';
import { problem, readCode } from '#lib/server/request.ts';
import { loadRoom, seatOf } from '#lib/server/rooms.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ params, locals }) => {
	const code = readCode(params.code);
	const snap = code && (await loadRoom(code));
	if (!snap) return problem('No room uses that code. Check it with the host.', 404);
	const players = inRoom(snap.players).length;
	return Response.json(
		{ code, game: snap.room.game, players, seated: !!seatOf(snap, locals.device) },
		{ headers: { 'cache-control': 'no-store' } }
	);
};
