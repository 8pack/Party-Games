import type { Client } from '@libsql/client';
import { error } from '@sveltejs/kit';
import { TURSO_AUTH_TOKEN, TURSO_DATABASE_URL, VERCEL } from '$app/env/private';
import { SCHEMA } from './schema.ts';

async function connect(): Promise<Client> {
	const url = TURSO_DATABASE_URL || 'file:local.db';
	if (!url.startsWith('file:')) {
		// No native files, so it suits Vercel. It can't open file: addresses.
		const { createClient } = await import('@libsql/client/web');
		const client = createClient({ url, authToken: TURSO_AUTH_TOKEN || undefined });
		// Once per server start, so a new database or a new table needs no separate step.
		await client.batch(SCHEMA, 'write');
		return client;
	}
	if (VERCEL) {
		console.error('Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN in Vercel, then deploy again.');
		error(503, "The game's database isn't connected yet.");
	}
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
