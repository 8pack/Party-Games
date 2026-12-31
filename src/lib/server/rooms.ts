// Rooms in the database. Every write is safe when several server copies act at once.
import { randomInt, randomUUID } from 'node:crypto';
import type { InStatement, Row } from '@libsql/client';
import { addNotice, advance, applyHostAction, inRoom, isConnected } from '../game/engine.ts';
import { CODE_LETTERS, sameName } from '../game/names.ts';
import { defaultSheeple, defaultWolf, type GameId } from '../game/settings.ts';
import type { HostAction, Player, Room, RoomState } from '../game/types.ts';
import { db } from './db.ts';

export interface Snapshot {
	room: Room;
	players: Player[];
}

const DAY = 24 * 60 * 60_000;
const TRIES = 5;
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
const isClash = (error: unknown) =>
	String((error as { code?: string })?.code ?? error).includes('CONSTRAINT');

const toRoom = (r: Row): Room => ({
	code: String(r.code),
	game: r.game as GameId,
	state: JSON.parse(String(r.state)),
	phaseId: Number(r.phase_id),
	rev: Number(r.rev),
	version: Number(r.version),
	phaseEndsAt: r.phase_ends_at === null ? null : Number(r.phase_ends_at),
	lastActionAt: Number(r.last_action_at),
	createdAt: Number(r.created_at)
});

const toPlayer = (r: Row): Player => ({
	id: String(r.id),
	name: String(r.name),
	colour: Number(r.colour),
	deviceHash: String(r.device_hash),
	joinedAt: Number(r.joined_at),
	lastSeen: Number(r.last_seen),
	leftAt: r.left_at === null ? null : Number(r.left_at)
});

export async function loadRoom(code: string): Promise<Snapshot | null> {
	const [rooms, players] = await (
		await db()
	).batch(
		[
			{ sql: 'SELECT * FROM rooms WHERE code = ?', args: [code] },
			{ sql: 'SELECT * FROM players WHERE room_code = ?', args: [code] }
		],
		'read'
	);
	return rooms.rows[0]
		? { room: toRoom(rooms.rows[0]), players: players.rows.map(toPlayer) }
		: null;
}

export const seatOf = (snap: Snapshot, device: string) =>
	snap.players.find((p) => p.deviceHash === device);

/** Raises version so every stream sends a fresh view. */
const bump = (code: string, now: number): InStatement => ({
	sql: 'UPDATE rooms SET version = version + 1, last_action_at = ? WHERE code = ?',
	args: [now, code]
});

type Change = {
	state: RoomState;
	/** Other rows to change. Each must end in a WHERE clause; the rev check is added to it. */
	also?: { sql: string; args: (string | number | null)[] }[];
	/** False for changes nobody made by hand, so they don't keep an idle room open. */
	byPlayer?: boolean;
};

/**
 * Reads the room, works out a change, and saves it only if nobody else got there first.
 * `work` runs again on fresh data if someone did. Return null to leave the room alone.
 */
export async function changeRoom(
	code: string,
	now: number,
	work: (snap: Snapshot) => Change | null
): Promise<boolean> {
	for (let i = 0; i < TRIES; i++) {
		if (i) await pause(10 + randomInt(40) * i);
		const snap = await loadRoom(code);
		const change = snap && work(snap);
		if (!change) return false;
		const { rev, lastActionAt } = snap.room;
		const results = await (
			await db()
		).batch(
			[
				// These run before the room's own update, while rev still has the value we read.
				...(change.also ?? []).map(({ sql, args }) => ({
					sql: `${sql} AND EXISTS (SELECT 1 FROM rooms WHERE code = ? AND rev = ?)`,
					args: [...args, code, rev]
				})),
				{
					sql: `UPDATE rooms SET state = ?, last_action_at = ?, rev = rev + 1, version = version + 1
						WHERE code = ? AND rev = ?`,
					args: [
						JSON.stringify(change.state),
						change.byPlayer === false ? lastActionAt : now,
						code,
						rev
					]
				}
			],
			'write'
		);
		if (results.at(-1)!.rowsAffected) return true;
	}
	throw new Error('The room was too busy to save a change');
}

export interface NewPlayer {
	name: string;
	colour: number;
}

export async function createRoom(
	game: GameId,
	device: string,
	who: NewPlayer,
	now: number
): Promise<string> {
	const client = await db();
	const old = 'SELECT code FROM rooms WHERE last_action_at < ?';
	await client.batch(
		[
			...['players', 'submissions', 'messages'].map((table) => ({
				sql: `DELETE FROM ${table} WHERE room_code IN (${old})`,
				args: [now - DAY]
			})),
			{ sql: 'DELETE FROM rooms WHERE last_action_at < ?', args: [now - DAY] }
		],
		'write'
	);

	for (let i = 0; i < 20; i++) {
		const code = Array.from({ length: 4 }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]).join('');
		const id = randomUUID();
		const state: RoomState = {
			phase: 'lobby',
			settings: game === 'wolf' ? defaultWolf() : defaultSheeple(),
			hostId: id,
			scores: {},
			notices: [],
			hostChange: null,
			awakeAt: now
		};
		try {
			await client.batch(
				[
					{
						sql: `INSERT INTO rooms (code, game, state, phase_id, rev, version, last_action_at, created_at)
							VALUES (?, ?, ?, 1, 1, 1, ?, ?)`,
						args: [code, game, JSON.stringify(state), now, now]
					},
					{
						sql: `INSERT INTO players (id, room_code, name, colour, device_hash, joined_at, last_seen)
							VALUES (?, ?, ?, ?, ?, ?, ?)`,
						args: [id, code, who.name, who.colour, device, now, now]
					}
				],
				'write'
			);
			return code;
		} catch (error) {
			if (!isClash(error)) throw error; // the code is in use: pick another
		}
	}
	throw new Error('No free room code');
}

export type JoinResult =
	| { ok: true }
	| { taken: string }
	| { error: string; closed?: boolean };

const FULL = { error: 'This room is full.' };
const CLOSED = { error: 'No room uses that code. Check it with the host.', closed: true };

/** Joins, comes back to a seat, or (once confirmed) moves a seat to this device. */
export async function joinRoom(
	code: string,
	device: string,
	who: NewPlayer | null,
	confirmed: boolean,
	now: number
): Promise<JoinResult> {
	const client = await db();
	for (let i = 0; i < TRIES; i++) {
		if (i) await pause(10 + randomInt(40) * i);
		const snap = await loadRoom(code);
		if (!snap) return CLOSED;
		const max = snap.room.state.settings.maxPlayers;
		const full = inRoom(snap.players).length >= max;

		// This device already has a seat: go straight back to it.
		const seat = seatOf(snap, device);
		if (seat) {
			if (seat.leftAt !== null) {
				if (full) return FULL;
				await client.batch(
					[
						{
							sql: 'UPDATE players SET left_at = NULL, last_seen = ? WHERE id = ? AND device_hash = ?',
							args: [now, seat.id, device]
						},
						bump(code, now)
					],
					'write'
				);
			}
			return { ok: true };
		}
		if (!who) return { error: 'Type your name to join.' };

		const same = snap.players.find((p) => sameName(p.name, who.name));
		if (same) {
			if (!confirmed) return { taken: same.name };
			if (same.leftAt !== null && full) return FULL;
			try {
				const moved = await changeRoom(code, now, ({ room, players }) => {
					const now_ = players.find((p) => p.id === same.id);
					if (now_?.deviceHash !== same.deviceHash) return null; // someone else just took it
					return {
						state: addNotice(room.state, `${now_.name} switched devices`, now),
						also: [
							{
								sql: 'UPDATE players SET device_hash = ?, last_seen = ?, left_at = NULL WHERE id = ?',
								args: [device, now, same.id]
							}
						]
					};
				});
				if (moved) return { ok: true };
			} catch (error) {
				if (!isClash(error)) throw error;
			}
			continue;
		}

		if (full) return FULL;
		try {
			// The limit is checked again inside the write, in case others join at the same moment.
			const [added] = await client.batch(
				[
					{
						sql: `INSERT INTO players (id, room_code, name, colour, device_hash, joined_at, last_seen)
							SELECT ?, code, ?, ?, ?, ?, ? FROM rooms WHERE code = ?
							AND (SELECT count(*) FROM players WHERE room_code = ? AND left_at IS NULL)
								< json_extract(state, '$.settings.maxPlayers')`,
						args: [randomUUID(), who.name, who.colour, device, now, now, code, code]
					},
					bump(code, now)
				],
				'write'
			);
			if (added.rowsAffected) return { ok: true };
		} catch (error) {
			if (!isClash(error)) throw error; // same name or device a moment ago: look again
		}
	}
	return { error: 'The room is busy. Try again.' };
}

/** Marks a player as here, and notes when a room wakes up after everyone was away. */
export async function touch(code: string, player: string, device: string, now: number) {
	await (
		await db()
	).execute({
		sql: `UPDATE players SET last_seen = ? WHERE id = ? AND room_code = ? AND device_hash = ?
			AND left_at IS NULL`,
		args: [now, player, code, device]
	});
}

/** Call before `touch` when a stream opens, so the host isn't replaced the moment a room wakes. */
export async function wakeRoom(snap: Snapshot, now: number) {
	const asleep = ({ players }: Snapshot) => !players.some((p) => isConnected(p, now));
	if (!asleep(snap)) return;
	await changeRoom(snap.room.code, now, (s) =>
		asleep(s) ? { state: { ...s.room.state, awakeAt: now }, byPlayer: false } : null
	);
}

/** Applies anything that is due. Safe for several server copies to call at once. */
export const advanceRoom = (code: string, now: number) =>
	changeRoom(code, now, ({ room, players }) => {
		const state = advance(room, players, now);
		return state && { state, byPlayer: false };
	});

export async function stayAwake(code: string, now: number) {
	await (
		await db()
	).execute({ sql: 'UPDATE rooms SET last_action_at = ? WHERE code = ?', args: [now, code] });
}

export async function leaveRoom(code: string, player: string, now: number) {
	await (
		await db()
	).batch(
		[
			{
				sql: 'UPDATE players SET left_at = ? WHERE id = ? AND room_code = ?',
				args: [now, player, code]
			},
			bump(code, now)
		],
		'write'
	);
	await advanceRoom(code, now);
}

/** Returns an error to show, or null. */
export async function editPlayer(
	code: string,
	player: string,
	who: NewPlayer,
	now: number
): Promise<string | null> {
	const taken = `Someone in this room is already called ${who.name}.`;
	const snap = await loadRoom(code);
	if (snap?.players.some((p) => p.id !== player && sameName(p.name, who.name))) return taken;
	try {
		await (
			await db()
		).batch(
			[
				{
					sql: 'UPDATE players SET name = ?, colour = ? WHERE id = ? AND room_code = ?',
					args: [who.name, who.colour, player, code]
				},
				bump(code, now)
			],
			'write'
		);
		return null;
	} catch (error) {
		if (isClash(error)) return taken;
		throw error;
	}
}

/** Returns an error to show, or null. */
export async function hostAction(
	code: string,
	player: string,
	action: HostAction,
	now: number
): Promise<string | null> {
	let problem: string | null = null;
	await changeRoom(code, now, ({ room, players }) => {
		problem = null;
		// Checked on every try: hosting may have passed on since the button was drawn.
		if (room.state.hostId !== player) {
			problem = 'Only the host can do that.';
			return null;
		}
		const result = applyHostAction(room, players, action, now);
		if ('error' in result) {
			problem = result.error;
			return null;
		}
		const gone = result.remove;
		return {
			state: result.state,
			also: gone
				? [
						{ sql: 'DELETE FROM submissions WHERE room_code = ? AND player_id = ?', args: [code, gone] },
						{ sql: 'DELETE FROM players WHERE room_code = ? AND id = ?', args: [code, gone] }
					]
				: []
		};
	});
	return problem;
}

export async function closeRoom(code: string, player: string): Promise<string | null> {
	const mine = `EXISTS (SELECT 1 FROM rooms WHERE code = ? AND json_extract(state, '$.hostId') = ?)`;
	const results = await (
		await db()
	).batch(
		[
			...['players', 'submissions', 'messages'].map((table) => ({
				sql: `DELETE FROM ${table} WHERE room_code = ? AND ${mine}`,
				args: [code, code, player]
			})),
			{
				sql: `DELETE FROM rooms WHERE code = ? AND json_extract(state, '$.hostId') = ?`,
				args: [code, player]
			}
		],
		'write'
	);
	return results.at(-1)!.rowsAffected ? null : 'Only the host can do that.';
}

/** The room this device was last playing in, for "Back to room CODE". */
export async function currentRoom(device: string, now: number) {
	const { rows } = await (
		await db()
	).execute({
		sql: `SELECT rooms.code, rooms.game FROM players JOIN rooms ON rooms.code = players.room_code
			WHERE players.device_hash = ? AND players.left_at IS NULL AND rooms.last_action_at > ?
			ORDER BY players.last_seen DESC LIMIT 1`,
		args: [device, now - DAY]
	});
	return rows[0] ? { code: String(rows[0].code), game: rows[0].game as GameId } : null;
}
