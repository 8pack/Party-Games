import { error } from '@sveltejs/kit';
import { cleanName, COLOURS, isCode, NAME_MAX } from '../game/names.ts';
import type { NewPlayer } from './rooms.ts';

/** Reads a JSON body. Insisting on the JSON type also stops other sites posting for a player. */
export async function readBody(request: Request): Promise<Record<string, unknown>> {
	if (!request.headers.get('content-type')?.startsWith('application/json')) error(415, 'Send JSON');
	const text = await request.text();
	if (text.length > 4000) error(413, 'Too long');
	try {
		const body = JSON.parse(text);
		if (body && typeof body === 'object' && !Array.isArray(body)) return body;
	} catch {
		// fall through
	}
	error(400, 'Bad request');
}

export function readCode(param: string): string {
	const code = param.toUpperCase();
	return isCode(code) ? code : '';
}

export function readPlayer(body: Record<string, unknown>): NewPlayer | string {
	const name = cleanName(body.name);
	if (!name) return `Your name needs 1 to ${NAME_MAX} characters.`;
	const { colour } = body;
	if (!Number.isInteger(colour) || !COLOURS[colour as number]) return 'Pick a colour.';
	return { name, colour: colour as number, anyColour: body.anyColour === true };
}

export const problem = (message: string, status = 400) =>
	Response.json({ error: message }, { status });
