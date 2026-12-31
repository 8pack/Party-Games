import { isGame } from '#lib/game/settings.ts';
import { problem, readBody, readPlayer } from '#lib/server/request.ts';
import { createRoom } from '#lib/server/rooms.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, locals }) => {
	const body = await readBody(request);
	const who = readPlayer(body);
	if (typeof who === 'string') return problem(who);
	if (!isGame(body.game)) return problem('Pick a game.');
	return Response.json({ code: await createRoom(body.game, locals.device, who, Date.now()) });
};
