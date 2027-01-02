// Rooms in the database. Every write is safe when several server copies act at once.
import { randomInt, randomUUID } from 'node:crypto';
import type { InStatement, Row } from '@libsql/client';
import { dislikable, isDislike } from '../game/dislike.ts';
import { addNotice, advance, applyHostAction, forNextRound, needsDraw, readSubmission } from '../game/engine.ts';
import { CODE_LETTERS, colourTaken, freeColour, sameName } from '../game/names.ts';
import { isReaction } from '../game/reactions.ts';
import { inRoom, isConnected } from '../game/players.ts';
import { defaultsFor, MAX_PLAYERS, type GameId } from '../game/settings.ts';
import type { Draw, HostAction, Player, Room, Step, Submission } from '../game/types.ts';
import { db } from './db.ts';
import { PACK_LISTS } from './packs.ts';

export interface Snapshot {
	room: Room;
	players: Player[];
	/** What players sent in during the current phase. Chat messages come last, in order. */
	subs: Submission[];
}

const DAY = 24 * 60 * 60_000;
const TRIES = 8;
const CHAT_SHOWN = 80;
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
const isClash = (error: unknown) =>
	String((error as { code?: string })?.code ?? error).includes('CONSTRAINT');

/** Rooms made before a setting existed get its default. */
const withDefaults = (game: GameId, state: Room['state']): Room['state'] => ({
	...state,
	settings: {
		...defaultsFor(game),
		...state.settings,
		// Rooms used to have a single pack.
		...('pack' in state.settings && !('packs' in state.settings) ? { packs: [(state.settings as { pack: unknown }).pack] } : {}),
		// Hints used to be vague, with words as a separate choice.
		...((state.settings as { sees?: string }).sees === 'word' && { sees: 'hint' })
	} as Room['state']['settings']
});

const toRoom = (r: Row): Room => ({
	code: String(r.code),
	game: r.game as GameId,
	state: withDefaults(r.game as GameId, JSON.parse(String(r.state))),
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
	const [rooms, players, subs, chat] = await (
		await db()
	).batch(
		[
			{ sql: 'SELECT * FROM rooms WHERE code = ?', args: [code] },
			{ sql: 'SELECT * FROM players WHERE room_code = ?', args: [code] },
			{
				sql: `SELECT player_id, item, value FROM submissions WHERE room_code = ?
					AND phase_id = (SELECT phase_id FROM rooms WHERE code = ?)`,
				args: [code, code]
			},
			{
				sql: `SELECT id, player_id, text FROM messages WHERE room_code = ?
					AND phase_id >= (SELECT coalesce(json_extract(state, '$.wolf.chatFrom'), json_extract(state, '$.sheeple.chatFrom'), phase_id)
						FROM rooms WHERE code = ?) ORDER BY id DESC LIMIT ?`,
				args: [code, code, CHAT_SHOWN]
			}
		],
		'read'
	);
	if (!rooms.rows[0]) return null;
	return {
		room: toRoom(rooms.rows[0]),
		players: players.rows.map(toPlayer),
		subs: [
			...subs.rows.map((r) => ({
				player: String(r.player_id),
				item: String(r.item),
				value: JSON.parse(String(r.value))
			})),
			...chat.rows.reverse().map((r) => ({
				player: String(r.player_id),
				item: `say:${r.id}`,
				value: String(r.text)
			}))
		]
	};
}

export const seatOf = (snap: Snapshot, device: string) =>
	snap.players.find((p) => p.deviceHash === device);

/** Colours other people in the room have. Someone who leaves gives theirs up. */
export const coloursTaken = (players: Player[], except?: string) =>
	inRoom(players).filter((p) => p.id !== except).map((p) => p.colour);
/** Checked inside each write too, in case two people pick one at the same moment. */
const COLOUR_FREE = `NOT EXISTS (SELECT 1 FROM players AS other
	WHERE other.room_code = ? AND other.colour = ? AND other.id <> ? AND other.left_at IS NULL)`;

/** Raises version so every stream sends a fresh view. */
const bump = (code: string, now: number): InStatement => ({
	sql: 'UPDATE rooms SET version = version + 1, last_action_at = ? WHERE code = ?',
	args: [now, code]
});

type Change = Step & {
	/** Other rows to change. Each must end in a WHERE clause; the check that nothing moved is added to it. */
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
		const { rev, version, phaseId, phaseEndsAt, lastActionAt } = snap.room;
		const also = [...(change.also ?? [])];
		if (change.phaseId)
			also.push(
				{ sql: 'DELETE FROM submissions WHERE room_code = ?', args: [code] },
				{
					// The chat after a vote lasts until the next word.
					sql: 'DELETE FROM messages WHERE room_code = ? AND phase_id < ?',
					args: [code, change.state.wolf?.chatFrom ?? change.state.sheeple?.chatFrom ?? change.phaseId]
				}
			);
		const results = await (
			await db()
		).batch(
			[
				// These run before the room's own update, while it still has the values we read.
				// `version` also moves when an answer or vote arrives, so none is lost to a phase change.
				...also.map(({ sql, args }) => ({
					sql: `${sql} AND EXISTS (SELECT 1 FROM rooms WHERE code = ? AND rev = ? AND version = ?)`,
					args: [...args, code, rev, version]
				})),
				{
					sql: `UPDATE rooms SET state = ?, game = ?, phase_id = ?, phase_ends_at = ?, last_action_at = ?,
							rev = rev + 1, version = version + 1
						WHERE code = ? AND rev = ? AND version = ?`,
					args: [
						JSON.stringify(change.state),
						change.game ?? snap.room.game,
						change.phaseId ?? phaseId,
						change.phaseEndsAt === undefined ? phaseEndsAt : change.phaseEndsAt,
						change.byPlayer === false ? lastActionAt : now,
						code,
						rev,
						version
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
	/** They didn't pick this colour themselves, so any free one will do. */
	anyColour?: boolean;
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
		const state: Room['state'] = {
			phase: 'lobby',
			settings: defaultsFor(game),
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
				// Someone may have picked their colour while they were away.
				const colour = freeColour(coloursTaken(snap.players), seat.colour);
				const [back] = await client.batch(
					[
						{
							sql: `UPDATE players SET left_at = NULL, last_seen = ?, colour = ?
								WHERE id = ? AND device_hash = ? AND ${COLOUR_FREE}`,
							args: [now, colour, seat.id, device, code, colour, seat.id]
						},
						bump(code, now)
					],
					'write'
				);
				if (!back.rowsAffected) continue;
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
					const colour =
						now_.leftAt === null ? now_.colour : freeColour(coloursTaken(players), now_.colour);
					return {
						state: addNotice(room.state, `${now_.name} switched devices`, now),
						also: [
							{
								sql: 'UPDATE players SET device_hash = ?, last_seen = ?, left_at = NULL, colour = ? WHERE id = ?',
								args: [device, now, colour, same.id]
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
		const taken = coloursTaken(snap.players);
		if (!who.anyColour && taken.includes(who.colour)) return { error: colourTaken(who.colour) };
		const colour = freeColour(taken, who.colour);
		try {
			// The limit is checked again inside the write, in case others join at the same moment.
			const id = randomUUID();
			const [added] = await client.batch(
				[
					{
						sql: `INSERT INTO players (id, room_code, name, colour, device_hash, joined_at, last_seen)
							SELECT ?, code, ?, ?, ?, ?, ? FROM rooms WHERE code = ?
							AND (SELECT count(*) FROM players WHERE room_code = ? AND left_at IS NULL)
								< json_extract(state, '$.settings.maxPlayers')
							AND ${COLOUR_FREE}`,
						args: [id, who.name, colour, device, now, now, code, code, code, colour, id]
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
export async function advanceRoom(code: string, now: number) {
	const first = await loadRoom(code);
	const draw = first && needsDraw(first.room, first.players) ? await pick(forNextRound(first.room, first.players)) : undefined;
	return changeRoom(code, now, ({ room, players, subs }) => {
		const step = advance(room, players, subs, now, draw);
		return step && { ...step, byPlayer: false };
	});
}

/** Reads the room, first moving it along if something is due. */
export async function currentSnap(code: string, now: number): Promise<Snapshot | null> {
	const snap = await loadRoom(code);
	if (!snap) return null;
	const { room, players, subs } = snap;
	if (!needsDraw(room, players) && !advance(room, players, subs, now)) return snap;
	await advanceRoom(code, now);
	return loadRoom(code);
}

/** Saves an answer, clue, vote, message or nudge. Returns an error to show, or null. */
export async function submit(
	snap: Snapshot,
	player: string,
	body: Record<string, unknown>,
	now: number
): Promise<string | null> {
	const { code, phaseId } = snap.room;
	const sent = readSubmission(snap.room, snap.players, snap.subs, player, body);
	if (!sent) return null;
	if ('error' in sent) return sent.error;
	const disliked = isDislike(sent.item) ? dislikable(snap.room, sent.item) : null;
	// These only happen if the room is still in the phase the player saw.
	await (
		await db()
	).batch(
		[
			sent.item === 'say'
				? {
						sql: `INSERT INTO messages (room_code, phase_id, player_id, text)
							SELECT code, phase_id, ?, ? FROM rooms WHERE code = ? AND phase_id = ?`,
						args: [player, String(sent.value), code, phaseId]
					}
				: {
						sql: `INSERT INTO submissions (room_code, phase_id, player_id, item, value)
							SELECT code, phase_id, ?, ?, ? FROM rooms WHERE code = ? AND phase_id = ?
							ON CONFLICT DO UPDATE SET value = excluded.value`,
						args: [player, sent.item, JSON.stringify(sent.value), code, phaseId]
					},
			{
				// These leave the version alone, so a burst of them never gets in the host's way.
				sql: `UPDATE rooms SET version = version + ?, last_action_at = ?
					WHERE code = ? AND phase_id = ?`,
				args: [isReaction(sent.item) || isDislike(sent.item) ? 0 : 1, now, code, phaseId]
			},
			...(disliked
				? [
						{
							sql: sent.value
								? `INSERT OR IGNORE INTO thumbs_down (game, text, voter)
									SELECT ?, ?, ? FROM rooms WHERE code = ? AND phase_id = ?`
								: `DELETE FROM thumbs_down WHERE game = ? AND text = ? AND voter = ?
									AND EXISTS (SELECT 1 FROM rooms WHERE code = ? AND phase_id = ?)`,
							args: [disliked.game, disliked.text, player, code, phaseId]
						}
					]
				: [])
		],
		'write'
	);
	return null;
}

/**
 * A random question or word that the room hasn't had. Each of its packs is as likely as the others, however big it is.
 * Once all have been used, they start over.
 */
async function pick({ game, state: { used = [], settings } }: Room): Promise<Draw> {
	const client = await db();
	const [table, column] = game === 'wolf' ? ['words', 'word'] : ['questions', 'text'];
	const lists = settings.packs.map((id) => ({ list: PACK_LISTS[id][game], at: randomInt(2 ** 40) }));
	const all = lists.flatMap((l) => l.list);
	const inPack = `${column} IN (SELECT value FROM json_each(?))`;
	const find = async (list: string[], skip: number[]) => {
		const { rows } = await client.execute({
			sql: `SELECT * FROM ${table} WHERE id = (SELECT id FROM ${table}
				WHERE ${inPack} AND id NOT IN (SELECT value FROM json_each(?)) ORDER BY random() LIMIT 1)`,
			args: [JSON.stringify(list), JSON.stringify(skip)]
		});
		return rows[0];
	};
	let fresh: Row | undefined;
	for (const { list } of lists.sort((x, y) => x.at - y.at)) if ((fresh = await find(list, used))) break;
	const row = fresh ?? (await find(all, used.slice(-1)));
	if (!row) throw new Error(`There are no ${table}. Run npm run db:setup`);
	const forget = fresh
		? []
		: (await client.execute({ sql: `SELECT id FROM ${table} WHERE ${inPack}`, args: [JSON.stringify(all)] })).rows.map((r) => Number(r.id));
	const about = { id: Number(row.id), forget };
	if (game === 'sheeple') return { ...about, text: String(row.text) };
	const roll = () => randomInt(2 ** 40);
	const wolfWords = (JSON.parse(String(row.wolf_words)) as string[])
		.map((word) => ({ word, at: roll() }))
		.sort((x, y) => x.at - y.at)
		.map((w) => w.word);
	return {
		...about,
		word: String(row.word),
		category: String(row.category),
		wolfWords,
		dice: Array.from({ length: MAX_PLAYERS }, roll)
	};
}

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
		// Keeping the colour they have is always fine.
		const [saved] = await (
			await db()
		).batch(
			[
				{
					sql: `UPDATE players SET name = ?, colour = ?
						WHERE id = ? AND room_code = ? AND (colour = ? OR ${COLOUR_FREE})`,
					args: [who.name, who.colour, player, code, who.colour, code, who.colour, player]
				},
				bump(code, now)
			],
			'write'
		);
		return saved.rowsAffected ? null : colourTaken(who.colour);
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
	now: number,
	/** The phase the host was looking at. A late tap from an earlier one is ignored. */
	seenPhase?: number
): Promise<string | null> {
	let problem: string | null = null;
	const before = ['start', 'next', 'skip'].includes(action.type) ? await loadRoom(code) : null;
	const draw = before ? await pick(forNextRound(before.room, before.players)) : undefined;
	await changeRoom(code, now, ({ room, players, subs }) => {
		problem = null;
		// Checked on every try: hosting may have passed on since the button was drawn.
		if (room.state.hostId !== player) {
			problem = 'Only the host can do that.';
			return null;
		}
		if (seenPhase !== undefined && seenPhase !== room.phaseId) return null;
		const result = applyHostAction(room, players, subs, action, now, draw);
		if ('error' in result) {
			problem = result.error;
			return null;
		}
		if (result.state === room.state) return null; // nothing to change
		const { remove: gone, unvote, ...step } = result;
		const also: Change['also'] = [];
		if (gone)
			also.push(
				{ sql: 'DELETE FROM submissions WHERE room_code = ? AND player_id = ?', args: [code, gone] },
				{ sql: 'DELETE FROM messages WHERE room_code = ? AND player_id = ?', args: [code, gone] },
				{ sql: 'DELETE FROM players WHERE room_code = ? AND id = ?', args: [code, gone] }
			);
		if (unvote)
			also.push({ sql: 'DELETE FROM submissions WHERE room_code = ? AND item = ?', args: [code, unvote] });
		return { ...step, also };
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
