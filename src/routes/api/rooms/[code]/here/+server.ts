// A small "still here" from each open screen, every 15 seconds.
import { readBody, readCode } from '#lib/server/request.ts';
import { touch } from '#lib/server/rooms.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ params, request, locals }) => {
	const code = readCode(params.code);
	const { seat } = await readBody(request);
	if (code && typeof seat === 'string') await touch(code, seat, locals.device, Date.now());
	return new Response(null, { status: 204 });
};
