import { beforeEach, describe, expect, it } from 'vitest';
import { db } from './db.ts';
import {
	advanceRoom,
	changeRoom,
	closeRoom,
	createRoom,
	currentRoom,
	hostAction,
	joinRoom,
	leaveRoom,
	loadRoom,
	seatOf,
	touch,
	wakeRoom
} from './rooms.ts';

const NOW = Date.now();
const who = (name: string) => ({ name, colour: 1 });
const seat = async (code: string, device: string) => seatOf((await loadRoom(code))!, device)!;
let code: string;

beforeEach(async () => {
	const client = await db();
	await client.batch(['DELETE FROM rooms', 'DELETE FROM players'], 'write');
	code = await createRoom('sheeple', 'dev-host', who('Ava'), NOW);
});

describe('joining', () => {
	it('lets exactly 20 of 25 people in when all join at once', async () => {
		const results = await Promise.all(
			Array.from({ length: 25 }, (_, i) => joinRoom(code, `dev-${i}`, who(`P${i}`), false, NOW))
		);
		expect(results.filter((r) => 'ok' in r)).toHaveLength(19);
		expect((await loadRoom(code))!.players).toHaveLength(20);
	});
	it('gives a contested name to one person and asks the other', async () => {
		const results = await Promise.all([
			joinRoom(code, 'dev-1', who('Sam'), false, NOW),
			joinRoom(code, 'dev-2', who('SAM'), false, NOW)
		]);
		expect(results.filter((r) => 'ok' in r)).toHaveLength(1);
		expect(results.filter((r) => 'taken' in r)).toHaveLength(1);
	});
	it('goes back to the same seat on the same device', async () => {
		await joinRoom(code, 'dev-1', who('Sam'), false, NOW);
		const before = await seat(code, 'dev-1');
		await leaveRoom(code, before.id, NOW);
		expect((await seat(code, 'dev-1')).leftAt).toBe(NOW);
		expect(await currentRoom('dev-1', NOW)).toBeNull();
		await joinRoom(code, 'dev-1', null, false, NOW + 5);
		expect(await seat(code, 'dev-1')).toMatchObject({ id: before.id, leftAt: null });
	});
	it('moves a seat and score to a new device only once confirmed', async () => {
		await joinRoom(code, 'dev-1', who('Sam'), false, NOW);
		const sam = await seat(code, 'dev-1');
		await changeRoom(code, NOW, ({ room }) => ({
			state: { ...room.state, scores: { [sam.id]: 7 } }
		}));
		expect(await joinRoom(code, 'dev-2', who('sam'), false, NOW)).toEqual({ taken: 'Sam' });
		expect((await seat(code, 'dev-1')).id).toBe(sam.id);
		expect(await joinRoom(code, 'dev-2', who('sam'), true, NOW)).toEqual({ ok: true });
		const snap = (await loadRoom(code))!;
		expect(seatOf(snap, 'dev-1')).toBeUndefined();
		expect(seatOf(snap, 'dev-2')!.id).toBe(sam.id);
		expect(snap.room.state.scores[sam.id]).toBe(7);
		expect(snap.room.state.notices.at(-1)?.text).toBe('Sam switched devices');
	});
});

describe('changes that race', () => {
	it('advances once when several server copies notice at the same time', async () => {
		await joinRoom(code, 'dev-1', who('Sam'), false, NOW);
		const later = NOW + 100_000;
		await touch(code, (await seat(code, 'dev-1')).id, 'dev-1', later);
		const done = await Promise.all(Array.from({ length: 5 }, () => advanceRoom(code, later)));
		expect(done.filter(Boolean)).toHaveLength(1);
		const { state } = (await loadRoom(code))!.room;
		expect(state.hostChange?.n).toBe(1);
		expect(state.hostId).toBe((await seat(code, 'dev-1')).id);
	});
	it('does not replace the host the moment a sleeping room wakes', async () => {
		await joinRoom(code, 'dev-1', who('Sam'), false, NOW);
		const later = NOW + 600_000;
		await wakeRoom((await loadRoom(code))!, later);
		await touch(code, (await seat(code, 'dev-1')).id, 'dev-1', later);
		expect(await advanceRoom(code, later + 30_000)).toBe(false);
	});
});

describe('host only', () => {
	it('refuses everyone else', async () => {
		await joinRoom(code, 'dev-1', who('Sam'), false, NOW);
		const sam = await seat(code, 'dev-1');
		const host = await seat(code, 'dev-host');
		const refused = 'Only the host can do that.';
		expect(await hostAction(code, sam.id, { type: 'remove', player: host.id }, NOW)).toBe(refused);
		expect(await closeRoom(code, sam.id)).toBe(refused);
		expect((await loadRoom(code))!.players).toHaveLength(2);
		expect(await hostAction(code, host.id, { type: 'remove', player: sam.id }, NOW)).toBeNull();
		expect(await joinRoom(code, 'dev-1', who('Sam'), false, NOW)).toEqual({ ok: true });
		expect((await seat(code, 'dev-1')).id).not.toBe(sam.id);
		expect(await closeRoom(code, host.id)).toBeNull();
		expect(await loadRoom(code)).toBeNull();
	});
	it('passes on when the host leaves, and is not taken back', async () => {
		await joinRoom(code, 'dev-1', who('Sam'), false, NOW);
		await leaveRoom(code, (await seat(code, 'dev-host')).id, NOW);
		await joinRoom(code, 'dev-host', null, false, NOW + 1);
		const { state } = (await loadRoom(code))!.room;
		expect(state.hostId).toBe((await seat(code, 'dev-1')).id);
	});
});

it('clears out rooms nobody has used for a day', async () => {
	await createRoom('wolf', 'dev-9', who('Zoe'), NOW + 25 * 60 * 60_000);
	expect(await loadRoom(code)).toBeNull();
	const { rows } = await (await db()).execute('SELECT count(*) AS n FROM players');
	expect(Number(rows[0].n)).toBe(1);
});
