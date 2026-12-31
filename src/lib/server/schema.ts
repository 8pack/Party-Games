import { QUESTIONS } from './questions.ts';
import { WORDS } from './words.ts';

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
	)`
];

/** Creates the tables and loads the questions and words. Safe to run more than once. */
export const SETUP = [
	...SCHEMA,
	{
		sql: 'INSERT OR IGNORE INTO questions (text) SELECT value FROM json_each(?)',
		args: [JSON.stringify(QUESTIONS)]
	},
	{
		// Better categories and hints replace the old ones. SQLite needs the WHERE to read ON CONFLICT correctly.
		sql: `INSERT INTO words (word, category, hint, wolf_words)
			SELECT value ->> 0, value ->> 1, '', value -> 2 FROM json_each(?) WHERE true
			ON CONFLICT(word) DO UPDATE SET
				category = excluded.category, hint = excluded.hint, wolf_words = excluded.wolf_words`,
		args: [JSON.stringify(WORDS)]
	}
];
