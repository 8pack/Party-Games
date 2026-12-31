// npm run db:setup
// Creates the tables. Uses local.db unless TURSO_DATABASE_URL is set. Safe to run twice.
import { createClient } from '@libsql/client';
import { SCHEMA } from '../src/lib/server/schema.ts';

const url = process.env.TURSO_DATABASE_URL || 'file:local.db';
const db = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN || undefined });
if (url.startsWith('file:')) await db.execute('PRAGMA journal_mode = WAL');
await db.batch(SCHEMA, 'write');
const { rows } = await db.execute(
	"SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
);
console.log(`Database ready (${url.startsWith('file:') ? url : 'Turso'}).`);
console.log(`Tables: ${rows.map((r) => r.name).join(', ')}`);
db.close();
