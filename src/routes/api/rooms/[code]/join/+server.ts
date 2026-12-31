import { poke } from '#lib/server/hub.ts';
import { problem, readBody, readCode, readPlayer } from '#lib/server/request.ts';
import { joinRoom } from '#lib/server/rooms.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ params, request, locals }) => {
	const code = readCode(params.code);
	if (!code) return problem('No room uses that code. Check it with the host.', 404);
	const body = await readBody(request);
	// With no name, this only goes back to a seat the device already has.
	const who = body.name === undefined ? null : readPlayer(body);
	if (typeof who === 'string') return problem(who);
	const result = await joinRoom(code, locals.device, who, body.confirmed === true, Date.now());
	if ('ok' in result) poke(code);
	if ('error' in result) return problem(result.error, result.closed ? 404 : 409);
	return Response.json(result);
};
