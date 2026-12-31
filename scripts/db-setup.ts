// npm run db:setup
// Creates the tables and loads the questions and words. Uses local.db unless TURSO_DATABASE_URL is set. Safe to run twice.
import { createClient } from '@libsql/client';
import { SETUP } from '../src/lib/server/schema.ts';

const url = process.env.TURSO_DATABASE_URL || 'file:local.db';
const db = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN || undefined });
if (url.startsWith('file:')) await db.execute('PRAGMA journal_mode = WAL');
await db.batch(SETUP, 'write');
const { rows } = await db.execute(
	"SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
);
console.log(`Database ready (${url.startsWith('file:') ? url : 'Turso'}).`);
console.log(`Tables: ${rows.map((r) => r.name).join(', ')}`);
for (const table of ['questions', 'words']) {
	const count = await db.execute(`SELECT count(*) AS n FROM ${table}`);
	console.log(`${table}: ${count.rows[0].n}`);
}
db.close();
