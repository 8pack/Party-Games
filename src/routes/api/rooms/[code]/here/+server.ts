// A small "still here" from each open screen, every 15 seconds.
import { readBody, readCode } from '#lib/server/request.ts';
import { stayAwake, touch } from '#lib/server/rooms.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ params, request, locals }) => {
	const code = readCode(params.code);
	const { seat, awake } = await readBody(request);
	if (code && typeof seat === 'string') await touch(code, seat, locals.device, Date.now());
	// "Still playing", pressed on a TV.
	if (code && awake === true) await stayAwake(code, Date.now());
	return new Response(null, { status: 204 });
};
