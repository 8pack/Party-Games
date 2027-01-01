import { createHash } from 'node:crypto';
import type { Client } from '@libsql/client';
import { PACK_QUESTIONS, PACK_WORDS } from './packs.ts';
import { QUESTIONS as MAIN_QUESTIONS } from './questions.ts';
import { WORDS as MAIN_WORDS } from './words.ts';

export const QUESTIONS = [...MAIN_QUESTIONS, ...PACK_QUESTIONS];
export const WORDS = [...MAIN_WORDS, ...PACK_WORDS];

const SCHEMA = [
	`CREATE TABLE IF NOT EXISTS rooms (
		code TEXT PRIMARY KEY,
		game TEXT NOT NULL,
		state TEXT NOT NULL,
		phase_id INTEGER NOT NULL,
		rev INTEGER NOT NULL,
		version INTEGER NOT NULL,
		phase_ends_at INTEGER,
		last_action_at INTEGER NOT NULL,
		created_at INTEGER NOT NULL
	)`,
	`CREATE TABLE IF NOT EXISTS players (
		id TEXT PRIMARY KEY,
		room_code TEXT NOT NULL,
		name TEXT NOT NULL,
		colour INTEGER NOT NULL,
		device_hash TEXT NOT NULL,
		joined_at INTEGER NOT NULL,
		last_seen INTEGER NOT NULL,
		left_at INTEGER
	)`,
	`CREATE INDEX IF NOT EXISTS players_by_room ON players(room_code)`,
	// One seat per name and per device in a room, even when two people join at the same moment.
	`CREATE UNIQUE INDEX IF NOT EXISTS players_name ON players(room_code, lower(name))`,
	`CREATE UNIQUE INDEX IF NOT EXISTS players_device ON players(device_hash, room_code)`,
	`CREATE TABLE IF NOT EXISTS submissions (
		room_code TEXT NOT NULL,
		phase_id INTEGER NOT NULL,
		player_id TEXT NOT NULL,
		item TEXT NOT NULL DEFAULT '',
		value TEXT NOT NULL,
		PRIMARY KEY (room_code, phase_id, player_id, item)
	)`,
	`CREATE TABLE IF NOT EXISTS messages (
		id INTEGER PRIMARY KEY,
		room_code TEXT NOT NULL,
		phase_id INTEGER NOT NULL,
		player_id TEXT NOT NULL,
		text TEXT NOT NULL
	)`,
	`CREATE INDEX IF NOT EXISTS messages_by_room ON messages(room_code)`,
	`CREATE TABLE IF NOT EXISTS questions (id INTEGER PRIMARY KEY, text TEXT NOT NULL UNIQUE)`,
	`CREATE TABLE IF NOT EXISTS words (
		id INTEGER PRIMARY KEY,
		word TEXT NOT NULL UNIQUE,
		category TEXT NOT NULL,
		hint TEXT NOT NULL, -- no longer used: a hint is now one of wolf_words
		wolf_words TEXT NOT NULL
	)`,
	// Kept after a room closes. The voter is that room's random player id, so each person counts once.
	`CREATE TABLE IF NOT EXISTS thumbs_down (
		game TEXT NOT NULL,
		text TEXT NOT NULL,
		voter TEXT NOT NULL,
		PRIMARY KEY (game, text, voter)
	)`,
	`CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)`
];

const QUESTION_LIST = JSON.stringify(QUESTIONS);
const WORD_LIST = JSON.stringify(WORDS);
const LISTS = createHash('sha256').update(QUESTION_LIST).update(WORD_LIST).digest('hex');

/** Adds and removes rows so the tables match the lists. New rows go in first, so a removed id isn't handed out again. */
const LOAD = [
	{
		sql: 'INSERT OR IGNORE INTO questions (text) SELECT value FROM json_each(?)',
		args: [QUESTION_LIST]
	},
	{
		sql: 'DELETE FROM questions WHERE text NOT IN (SELECT value FROM json_each(?))',
		args: [QUESTION_LIST]
	},
	{
		// Better categories and hints replace the old ones. SQLite needs the WHERE to read ON CONFLICT correctly.
		sql: `INSERT INTO words (word, category, hint, wolf_words)
			SELECT value ->> 0, value ->> 1, '', value -> 2 FROM json_each(?) WHERE true
			ON CONFLICT(word) DO UPDATE SET
				category = excluded.category, hint = excluded.hint, wolf_words = excluded.wolf_words`,
		args: [WORD_LIST]
	},
	{
		sql: 'DELETE FROM words WHERE word NOT IN (SELECT value ->> 0 FROM json_each(?))',
		args: [WORD_LIST]
	},
	{ sql: "INSERT OR REPLACE INTO meta (key, value) VALUES ('lists', ?)", args: [LISTS] }
];

/** Creates the tables, and loads the questions and words if they have changed. Safe to run more than once. */
export async function setUp(client: Client) {
	const results = await client.batch(
		[
			...SCHEMA,
			`SELECT (SELECT value FROM meta WHERE key = 'lists') AS lists,
				(SELECT count(*) FROM questions) AS questions, (SELECT count(*) FROM words) AS words`
		],
		'write'
	);
	const now = results.at(-1)!.rows[0];
	const loaded =
		now.lists === LISTS && Number(now.questions) === QUESTIONS.length && Number(now.words) === WORDS.length;
	if (!loaded) await client.batch(LOAD, 'write');
}
