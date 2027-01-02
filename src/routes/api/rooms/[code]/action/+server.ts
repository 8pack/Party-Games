import { dev } from '$app/env';
import { viewFor } from '#lib/game/engine.ts';
import { PLAIN_ACTIONS, type HostAction } from '#lib/game/types.ts';
import { poke } from '#lib/server/hub.ts';
import { problem, readBody, readCode, readPlayer } from '#lib/server/request.ts';
import {
	closeRoom,
	currentSnap,
	editPlayer,
	hostAction,
	leaveRoom,
	loadRoom,
	seatOf,
	stayAwake,
	submit
} from '#lib/server/rooms.ts';
import { addTestPlayers } from '#lib/server/testPlayers.ts';
import type { RequestHandler } from './$types';

/** The host's action, field by field, or null if it isn't one. */
function readHostAction(body: Record<string, unknown>): HostAction | null {
	const text = (key: string) => String(body[key] ?? '');
	switch (body.type) {
		case 'settings':
			return { type: 'settings', changes: body.changes };
		case 'makeHost':
		case 'remove':
			return { type: body.type, player: text('player') };
		case 'match':
			return { type: 'match', a: text('a'), b: text('b') };
		case 'addVote':
			return { type: 'addVote', player: text('player') };
		case 'wool':
		case 'sheep':
		case 'gotIt':
			return { type: body.type, player: text('player'), on: body.on === true };
		case 'undo':
		case 'apart':
			return { type: body.type, id: text('id') };
	}
	const type = PLAIN_ACTIONS.find((name) => name === body.type);
	return type ? { type } : null;
}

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
		case 'testPlayers':
			failed = dev ? await addTestPlayers(code, seat.id, now) : 'Unknown action.';
			break;
		case 'answer':
		case 'vote':
		case 'baa':
		case 'ready':
		case 'clue':
		case 'say':
		case 'guess':
		case 'react':
		case 'dislike':
			failed = await submit(snap, seat.id, body, now);
			break;
		default: {
			const action = readHostAction(body);
			if (!action) {
				failed = 'Unknown action.';
				break;
			}
			// Late taps from an earlier phase are ignored; the fresh view below puts the screen right.
			const anyTime = ['makeHost', 'remove', 'settings'].includes(action.type);
			const seen = anyTime ? undefined : Number(body.phaseId);
			failed = await hostAction(code, seat.id, action, now, seen);
		}
	}
	const fresh = await currentSnap(code, Date.now());
	poke(code);
	if (failed) return problem(failed, 409);
	if (!fresh) return problem('This room has closed.', 404);
	return Response.json({
		view: viewFor(fresh.room, fresh.players, fresh.subs, { player: seat.id }, Date.now())
	});
};
