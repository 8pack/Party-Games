import type { Client } from '@libsql/client';
import { TURSO_AUTH_TOKEN, TURSO_DATABASE_URL, VERCEL } from '$app/env/private';
import { SCHEMA } from './schema.ts';

async function connect(): Promise<Client> {
	const url = TURSO_DATABASE_URL || 'file:local.db';
	if (!url.startsWith('file:')) {
		// No native files, so it suits Vercel. It can't open file: addresses.
		const { createClient } = await import('@libsql/client/web');
		return createClient({ url, authToken: TURSO_AUTH_TOKEN || undefined });
	}
	if (VERCEL) throw new Error('Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN in Vercel.');
	const { createClient } = await import('@libsql/client');
	const client = createClient({ url, timeout: 5000 });
	await client.execute('PRAGMA journal_mode = WAL');
	await client.batch(SCHEMA, 'write');
	return client;
}

let opening: Promise<Client> | undefined;

export function db(): Promise<Client> {
	opening ??= connect().catch((error) => {
		opening = undefined; // let the next request try again
		throw error;
	});
	return opening;
}
