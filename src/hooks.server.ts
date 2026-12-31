import { createHash, randomBytes } from 'node:crypto';
import type { Handle } from '@sveltejs/kit/hooks';

const COOKIE = 'party_device';
const YEAR = 365 * 24 * 60 * 60;

export const handle: Handle = async ({ event, resolve }) => {
	const saved = event.cookies.get(COOKIE);
	const id = saved && /^[0-9a-f]{64}$/.test(saved) ? saved : randomBytes(32).toString('hex');
	event.locals.device = createHash('sha256').update(id).digest('hex');
	// Renewed on every page visit. API calls only set it if it is missing.
	if (id !== saved || !event.url.pathname.startsWith('/api/')) {
		event.cookies.set(COOKIE, id, {
			path: '/',
			httpOnly: true,
			sameSite: 'lax',
			secure: event.url.protocol === 'https:', // plain http is only ever used locally
			maxAge: YEAR
		});
	}
	return resolve(event);
};
