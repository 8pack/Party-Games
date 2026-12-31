import { viewFor } from '#lib/game/engine.ts';
import type { HostAction } from '#lib/game/types.ts';
import { poke } from '#lib/server/hub.ts';
import { problem, readBody, readCode, readPlayer } from '#lib/server/request.ts';
import {
	closeRoom,
	editPlayer,
	hostAction,
	leaveRoom,
	loadRoom,
	seatOf,
	stayAwake
} from '#lib/server/rooms.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ params, request, locals }) => {
	const code = readCode(params.code);
	const body = await readBody(request);
	const snap = code ? await loadRoom(code) : null;
	const seat = snap && seatOf(snap, locals.device);
	if (!snap || !seat || seat.leftAt !== null) return problem("You're not in this room.", 403);

	const now = Date.now();
	let failed: string | null = null;
	switch (body.type) {
		case 'awake':
			await stayAwake(code, now);
			break;
		case 'edit': {
			const who = readPlayer(body);
			failed = typeof who === 'string' ? who : await editPlayer(code, seat.id, who, now);
			break;
		}
		case 'leave':
			await leaveRoom(code, seat.id, now);
			poke(code);
			return Response.json({ left: true });
		case 'close':
			failed = await closeRoom(code, seat.id);
			poke(code);
			if (failed) break;
			return Response.json({ left: true });
		case 'settings':
		case 'makeHost':
		case 'remove': {
			const action =
				body.type === 'settings'
					? { type: body.type, changes: body.changes }
					: { type: body.type, player: String(body.player) };
			// Late taps from an earlier phase are ignored; the fresh view below puts the screen right.
			if (body.type === 'settings' && body.phaseId !== snap.room.phaseId) break;
			failed = await hostAction(code, seat.id, action as HostAction, now);
			break;
		}
		default:
			failed = 'Unknown action.';
	}
	poke(code);
	if (failed) return problem(failed, 409);

	const fresh = await loadRoom(code);
	if (!fresh) return problem('This room has closed.', 404);
	return Response.json({
		view: viewFor(fresh.room, fresh.players, { player: seat.id }, Date.now())
	});
};
