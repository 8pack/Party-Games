import { beforeEach, describe, expect, it } from 'vitest';
import { db } from './db.ts';
import { mostDisliked } from './dislikes.ts';
import { PACK_LISTS } from './packs.ts';
import { QUESTIONS, setUp, WORDS } from './schema.ts';
import { addTestPlayers, runTestPlayers } from './testPlayers.ts';
import {
	advanceRoom,
	changeRoom,
	closeRoom,
	createRoom,
	currentRoom,
	editPlayer,
	hostAction,
	joinRoom,
	leaveRoom,
	loadRoom,
	seatOf,
	submit,
	touch,
	wakeRoom
} from './rooms.ts';
import { viewFor } from '../game/engine.ts';
import { COLOURS } from '../game/names.ts';
import { PACKS, tapPack, type GameId } from '../game/settings.ts';
import type { PlainAction } from '../game/types.ts';

const NOW = Date.now();
let next = 0;
const who = (name: string, colour = next++ % COLOURS.length) => ({ name, colour });
const seat = async (code: string, device: string) => seatOf((await loadRoom(code))!, device)!;
let code: string;

beforeEach(async () => {
	const client = await db();
	await client.batch(['DELETE FROM rooms', 'DELETE FROM players', 'DELETE FROM submissions', 'DELETE FROM thumbs_down'], 'write');
	next = 0;
	code = await createRoom('sheeple', 'dev-host', who('Ava'), NOW);
});

describe('colours', () => {
	const clash = { error: 'Someone already has Yellow. Check your colour, then try again.' };
	const colourOf = async (device: string) => (await seat(code, device)).colour;
	it('belong to one person at a time', async () => {
		expect(await joinRoom(code, 'dev-1', who('Sam', 0), false, NOW)).toEqual(clash);
		const all = await Promise.all(
			Array.from({ length: 8 }, (_, i) => joinRoom(code, `dev-${i}`, who(`P${i}`, 5), false, NOW))
		);
		expect(all.filter((r) => 'ok' in r)).toHaveLength(1);
		expect(all.filter((r) => 'error' in r)).toHaveLength(7);
	});
	it('are handed out when people join at once without picking one', async () => {
		const all = await Promise.all(
			Array.from({ length: 19 }, (_, i) =>
				joinRoom(code, `dev-${i}`, { ...who(`P${i}`, 0), anyColour: true }, false, NOW)
			)
		);
		expect(all.every((r) => 'ok' in r)).toBe(true);
		const { players } = (await loadRoom(code))!;
		expect(new Set(players.map((p) => p.colour)).size).toBe(20);
	});
	it('can be changed to a free one, or kept', async () => {
		await joinRoom(code, 'dev-1', who('Sam', 3), false, NOW);
		const { id } = await seat(code, 'dev-1');
		expect(await editPlayer(code, id, who('Sam', 0), NOW)).toBe(clash.error);
		expect(await editPlayer(code, id, who('Samuel', 3), NOW)).toBeNull();
		expect(await editPlayer(code, id, who('Samuel', 39), NOW)).toBeNull();
		expect(await seat(code, 'dev-1')).toMatchObject({ name: 'Samuel', colour: 39 });
	});
	it('are free once someone leaves, who gets another if they come back', async () => {
		await joinRoom(code, 'dev-1', who('Sam', 3), false, NOW);
		await leaveRoom(code, (await seat(code, 'dev-1')).id, NOW);
		expect(await joinRoom(code, 'dev-2', who('Jo', 3), false, NOW)).toEqual({ ok: true });
		expect(await joinRoom(code, 'dev-1', null, false, NOW)).toEqual({ ok: true });
		expect([0, 3]).not.toContain(await colourOf('dev-1'));
		const mine = await colourOf('dev-1');
		await leaveRoom(code, (await seat(code, 'dev-1')).id, NOW);
		await joinRoom(code, 'dev-3', who('Sam', 0), true, NOW);
		expect(await colourOf('dev-3')).toBe(mine);
	});
	it('are 40 different ones that dark text can be read on', () => {
		expect(COLOURS).toHaveLength(40);
		expect(new Set(COLOURS.map((c) => c.name)).size).toBe(40);
		const light = (hex: string) =>
			[0.2126, 0.7152, 0.0722].reduce((sum, part, i) => {
				const c = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
				return sum + part * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
			}, 0.05);
		for (const { name, hex } of COLOURS) expect(light(hex) / light('#232a22'), name).toBeGreaterThan(4.5);
	});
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

describe('a Sheeple round', () => {
	const snapOf = async () => (await loadRoom(code))!;
	async function begin(names = ['Sam', 'Jo', 'Kim']) {
		for (const name of names) await joinRoom(code, `dev-${name}`, who(name), false, NOW);
		const host = await seat(code, 'dev-host');
		expect(await hostAction(code, host.id, { type: 'start' }, NOW)).toBeNull();
		const snap = await snapOf();
		return { host, snap, ids: snap.players.map((p) => p.id), phaseId: snap.room.phaseId };
	}
	it('moves on once when several server copies see the same timer run out', async () => {
		const { phaseId } = await begin();
		const later = NOW + 47_000;
		for (const p of (await snapOf()).players) await touch(code, p.id, p.deviceHash, later);
		const done = await Promise.all(Array.from({ length: 6 }, () => advanceRoom(code, later)));
		expect(done.filter(Boolean)).toHaveLength(1);
		const { room } = await snapOf();
		expect(room.state.phase).toBe('match');
		expect(room.phaseId).toBe(phaseId + 1);
	});
	it('scores once however often the host taps', async () => {
		const { host, snap, ids, phaseId } = await begin();
		await Promise.all(ids.map((id) => submit(snap, id, { type: 'answer', phaseId, text: 'x' }, NOW)));
		expect((await snapOf()).subs).toHaveLength(4);
		await Promise.all([advanceRoom(code, NOW), advanceRoom(code, NOW)]);
		const seen = (await snapOf()).room.phaseId;
		await Promise.all(
			Array.from({ length: 5 }, () => hostAction(code, host.id, { type: 'toVote' }, NOW, seen))
		);
		const { room, subs } = await snapOf();
		expect(room.state.phase).toBe('results');
		expect(room.phaseId).toBe(seen + 1);
		expect(Object.values(room.state.scores)).toEqual([1, 1, 1, 1]);
		expect(subs).toEqual([]);
	});
	it('never loses an answer that arrives as the host goes on', async () => {
		const { host, snap, ids, phaseId } = await begin();
		await submit(snap, ids[0], { type: 'answer', phaseId, text: 'x' }, NOW);
		await Promise.all([
			hostAction(code, host.id, { type: 'goOn' }, NOW, phaseId),
			...ids.slice(1).map((id) => submit(snap, id, { type: 'answer', phaseId, text: 'x' }, NOW))
		]);
		// Each answer either counted or came too late. None is left behind in the new phase.
		const { room, subs } = await snapOf();
		expect(room.state.phase).toBe('match');
		expect(room.state.sheeple!.answers.length).toBeGreaterThan(0);
		expect(subs).toEqual([]);
		const { rows } = await (await db()).execute('SELECT count(*) AS n FROM submissions');
		expect(Number(rows[0].n)).toBe(0);
	});
	it('does not repeat a question until all have been used', async () => {
		const { host } = await begin();
		const { rows } = await (await db()).execute('SELECT count(*) AS n FROM questions');
		const total = PACK_LISTS.mixed.sheeple.length;
		expect(total).toBe(QUESTIONS.length);
		expect(Number(rows[0].n)).toBe(total);
		const first = (await snapOf()).room.state;
		// Half are marked as used already, because going through all of them takes too long.
		const half = (await (await db()).execute({
			sql: 'SELECT id, text FROM questions WHERE id <> ? ORDER BY random() LIMIT ?',
			args: [first.used![0], Math.floor(total / 2)]
		})).rows;
		await (await db()).execute({
			sql: "UPDATE rooms SET state = json_set(state, '$.used', json(?)) WHERE code = ?",
			args: [JSON.stringify([...half.map((r) => Number(r.id)), ...first.used!]), code]
		});
		const asked = [...half.map((r) => String(r.text)), first.sheeple!.question];
		while (asked.length < total) {
			await hostAction(code, host.id, { type: 'skip' }, NOW);
			asked.push((await snapOf()).room.state.sheeple!.question);
		}
		expect(new Set(asked).size).toBe(total);
		await hostAction(code, host.id, { type: 'skip' }, NOW);
		const { state } = (await snapOf()).room;
		expect(state.used).toHaveLength(1);
		expect(state.sheeple!.question).not.toBe(asked.at(-1));
	}, 60_000);
	it('only lets the host run it', async () => {
		const { ids } = await begin();
		expect(await hostAction(code, ids[1], { type: 'skip' }, NOW)).toBe('Only the host can do that.');
	});
});

describe('theme packs', () => {
	it.each(PACKS)('$name has plenty for both games, all in the database', async ({ id }) => {
		for (const [game, table, column] of [['sheeple', 'questions', 'text'], ['wolf', 'words', 'word']] as const) {
			const list = PACK_LISTS[id][game];
			expect(list.length).toBeGreaterThanOrEqual(250);
			expect(new Set(list).size).toBe(list.length);
			const { rows } = await (await db()).execute({
				sql: `SELECT count(*) AS n FROM ${table} WHERE ${column} IN (SELECT value FROM json_each(?))`,
				args: [JSON.stringify(list)]
			});
			expect(Number(rows[0].n)).toBe(list.length);
		}
	});
	it('only ask what is in the pack, start over when it runs out, and remember the rest', async () => {
		for (const n of [1, 2, 3]) await joinRoom(code, `dev-${n}`, who(`P${n}`), false, NOW);
		const host = await seat(code, 'dev-host');
		const stateOf = async () => (await loadRoom(code))!.room.state;
		// A pack that shares nothing with the next one, so the first question can't come up again.
		await hostAction(code, host.id, { type: 'settings', changes: { packs: ['adults'] } }, NOW);
		expect(PACK_LISTS.adults.sheeple.filter((q) => PACK_LISTS.caribbean.sheeple.includes(q))).toEqual([]);
		await hostAction(code, host.id, { type: 'start' }, NOW);
		const [before] = (await stateOf()).used!;
		await hostAction(code, host.id, { type: 'end' }, NOW);
		expect(await hostAction(code, host.id, { type: 'settings', changes: { packs: ['caribbean'] } }, NOW)).toBeNull();
		await hostAction(code, host.id, { type: 'again' }, NOW);
		await hostAction(code, host.id, { type: 'start' }, NOW);
		const list = PACK_LISTS.caribbean.sheeple;
		const asked = [(await stateOf()).sheeple!.question];
		while (asked.length < list.length) {
			await hostAction(code, host.id, { type: 'skip' }, NOW);
			asked.push((await stateOf()).sheeple!.question);
		}
		expect([...asked].sort()).toEqual([...list].sort());
		await hostAction(code, host.id, { type: 'skip' }, NOW);
		const { used, sheeple } = await stateOf();
		expect(used).toHaveLength(2);
		expect(used![0]).toBe(before);
		expect(sheeple!.question).not.toBe(asked.at(-1));
		// The pack comes along to the other game.
		await hostAction(code, host.id, { type: 'switch' }, NOW);
		await hostAction(code, host.id, { type: 'start' }, NOW);
		expect(PACK_LISTS.caribbean.wolf).toContain((await stateOf()).wolf!.word);
		for (const packs of [['nope'], [], ['mixed', 'food'], ['food', 'food'], 'food', null])
			expect(await hostAction(code, host.id, { type: 'settings', changes: { packs } }, NOW)).toBeTruthy();
	}, 30_000);
	it('leave "A bit of everything" on its own', () => {
		expect(tapPack(['mixed'], 'food')).toEqual(['food']);
		expect(tapPack(['food'], 'caribbean')).toEqual(['food', 'caribbean']);
		expect(tapPack(['food', 'caribbean'], 'mixed')).toEqual(['mixed']);
		expect(tapPack(['food', 'caribbean'], 'food')).toEqual(['caribbean']);
		expect(tapPack(['food'], 'food')).toEqual(['mixed']);
		expect(tapPack(['mixed'], 'mixed')).toEqual(['mixed']);
	});
	it('take equal turns when mixed, however big they are, and use every one before starting over', async () => {
		for (const n of [1, 2, 3]) await joinRoom(code, `dev-${n}`, who(`P${n}`), false, NOW);
		const host = await seat(code, 'dev-host');
		const question = async () => (await loadRoom(code))!.room.state.sheeple!.question;
		await hostAction(code, host.id, { type: 'settings', changes: { packs: ['family', 'caribbean'] } }, NOW);
		await hostAction(code, host.id, { type: 'start' }, NOW);
		let island = 0;
		for (let i = 0; i < 200; i++) {
			await hostAction(code, host.id, { type: 'skip' }, NOW);
			if (PACK_LISTS.caribbean.sheeple.includes(await question())) island++;
		}
		// About 100. By size alone it would be about 50.
		expect(island).toBeGreaterThan(65);
		expect(island).toBeLessThan(135);
		// Once one pack is used up, the other carries on without repeats.
		const client = await db();
		const ids = async (list: string[]) =>
			(
				await client.execute({
					sql: 'SELECT id FROM questions WHERE text IN (SELECT value FROM json_each(?)) ORDER BY id',
					args: [JSON.stringify(list)]
				})
			).rows.map((r) => Number(r.id));
		const family = await ids(PACK_LISTS.family.sheeple);
		const used = [...(await ids(PACK_LISTS.caribbean.sheeple)), ...family.slice(0, -1)];
		await client.execute({
			sql: "UPDATE rooms SET state = json_set(state, '$.used', json(?)) WHERE code = ?",
			args: [JSON.stringify(used), code]
		});
		await hostAction(code, host.id, { type: 'skip' }, NOW);
		expect((await loadRoom(code))!.room.state.used).toEqual([...used, family.at(-1)]);
		await hostAction(code, host.id, { type: 'skip' }, NOW);
		expect((await loadRoom(code))!.room.state.used).toHaveLength(1);
	}, 30_000);
	it('still work in a room made when there could only be one', async () => {
		await (await db()).execute({
			sql: "UPDATE rooms SET state = json_set(json_remove(state, '$.settings.packs'), '$.settings.pack', 'food') WHERE code = ?",
			args: [code]
		});
		const host = await seat(code, 'dev-host');
		expect((await loadRoom(code))!.room.state.settings.packs).toEqual(['food']);
		await hostAction(code, host.id, { type: 'settings', changes: { packs: ['screen'] } }, NOW);
		expect((await loadRoom(code))!.room.state.settings).toMatchObject({ packs: ['screen'] });
	});
	it('are all in "A bit of everything"', () => {
		const { mixed, ...others } = PACK_LISTS;
		for (const game of ['sheeple', 'wolf'] as const)
			expect(new Set(mixed[game])).toEqual(new Set([...mixed[game], ...Object.values(others).flatMap((p) => p[game])]));
	});
	it('keep what was written for Adults only and Caribbean out of Family', () => {
		const { family, adults, caribbean } = PACK_LISTS;
		for (const game of ['sheeple', 'wolf'] as const)
			for (const text of [...adults[game], ...caribbean[game]]) expect(family[game]).not.toContain(text);
	});
});

describe('a thumbs down', () => {
	const give = async (device: string, on: boolean, phaseId?: number, hint?: string) => {
		const snap = (await loadRoom(code))!;
		const { id } = await seat(code, device);
		return submit(snap, id, { type: 'dislike', on, phaseId: phaseId ?? snap.room.phaseId, hint }, NOW);
	};
	const times = async (text: string) => (await mostDisliked()).find((d) => d.text === text)?.times ?? 0;
	it('counts once for each person, can be taken back, and outlasts the room', async () => {
		for (const n of [1, 2, 3]) await joinRoom(code, `dev-${n}`, who(`P${n}`), false, NOW);
		const host = await seat(code, 'dev-host');
		await hostAction(code, host.id, { type: 'settings', changes: { mode: 'live', packs: ['caribbean'] } }, NOW);
		await hostAction(code, host.id, { type: 'start' }, NOW);
		const { room } = (await loadRoom(code))!;
		const { question } = room.state.sheeple!;
		await give('dev-1', true);
		await give('dev-1', true);
		await give('dev-2', true);
		expect(await times(question)).toBe(2);
		const snap = (await loadRoom(code))!;
		expect(snap.room.version).toBe(room.version); // so it never gets in the host's way
		const seen = async (device: string) => viewFor(snap.room, snap.players, snap.subs, { player: (await seat(code, device)).id }, NOW).disliked;
		expect([await seen('dev-1'), await seen('dev-3')]).toEqual([true, false]);
		expect(viewFor(snap.room, snap.players, snap.subs, 'tv', NOW).disliked).toBeNull();
		await give('dev-2', false);
		expect(await times(question)).toBe(1);
		await hostAction(code, host.id, { type: 'skip' }, NOW);
		await give('dev-3', true, room.phaseId); // too late
		expect(await times((await loadRoom(code))!.room.state.sheeple!.question)).toBe(0);
		await closeRoom(code, host.id);
		expect(await times(question)).toBe(1);
		expect((await mostDisliked()).find((d) => d.text === question)).toMatchObject({ game: 'sheeple', packs: ['Caribbean'] });
	});
	it("can't be given while the word is still secret", async () => {
		for (const n of [1, 2, 3]) await joinRoom(code, `dev-${n}`, who(`P${n}`), false, NOW);
		const host = await seat(code, 'dev-host');
		await hostAction(code, host.id, { type: 'switch' }, NOW);
		await hostAction(code, host.id, { type: 'start' }, NOW);
		await give('dev-1', true);
		const snap = (await loadRoom(code))!;
		expect(viewFor(snap.room, snap.players, snap.subs, { player: host.id }, NOW).disliked).toBeNull();
		expect(await times(snap.room.state.wolf!.word)).toBe(0);
	});
	it("can be for the wolf's hint or category, apart from the word, once they are out", async () => {
		for (const n of [1, 2, 3]) await joinRoom(code, `dev-${n}`, who(`P${n}`), false, NOW);
		const host = await seat(code, 'dev-host');
		await hostAction(code, host.id, { type: 'switch' }, NOW);
		await hostAction(code, host.id, { type: 'settings', changes: { mode: 'live', sees: 'both', rounds: 1 } }, NOW);
		await hostAction(code, host.id, { type: 'start' }, NOW);
		const { word, category, given } = (await loadRoom(code))!.room.state.wolf!;
		const [hint] = Object.values(given);
		const about = async () => (await mostDisliked()).filter((d) => d.text === word).map((d) => [d.hint, d.times]);
		await give('dev-1', true, undefined, hint); // still secret
		for (const type of ['goOn', 'goOn', 'showWord'] as const) await hostAction(code, host.id, { type }, NOW);
		expect((await loadRoom(code))!.room.state.phase).toBe('result');
		await give('dev-1', true, undefined, 'made up');
		expect(await about()).toEqual([]);
		await give('dev-1', true, undefined, hint);
		await give('dev-2', true, undefined, hint);
		await give('dev-2', true, undefined, category);
		expect(await about()).toEqual([[hint, 2], [category, 1]]);
		const snap = (await loadRoom(code))!;
		const view = viewFor(snap.room, snap.players, snap.subs, { player: (await seat(code, 'dev-2')).id }, NOW);
		expect([view.disliked, view.dislikedHints]).toEqual([false, [category, hint]]);
		await give('dev-2', false, undefined, category);
		expect(await about()).toEqual([[hint, 2]]);
	});
});

describe('moving to the other game', () => {
	it('is saved, and everyone who asks for the code gets the new game', async () => {
		for (const n of [1, 2, 3]) await joinRoom(code, `dev-${n}`, who(`P${n}`), false, NOW);
		const host = await seat(code, 'dev-host');
		expect(await hostAction(code, host.id, { type: 'switch' }, NOW)).toBeNull();
		const snap = (await loadRoom(code))!;
		expect(snap.room).toMatchObject({ code, game: 'wolf', state: { settings: { wolves: 1 } } });
		expect(snap.players).toHaveLength(4);
	});
});

it('turns the old "Word" setting into "Hint"', async () => {
	const host = await seat(code, 'dev-host');
	await hostAction(code, host.id, { type: 'switch' }, NOW);
	await (await db()).execute("UPDATE rooms SET state = json_set(state, '$.settings.sees', 'word')");
	expect((await loadRoom(code))!.room.state.settings).toMatchObject({ sees: 'hint' });
});

describe('the chat after the vote', () => {
	it('carries on from the guess to the result, and is gone with the next word', async () => {
		for (const n of [1, 2, 3]) await joinRoom(code, `dev-${n}`, who(`P${n}`), false, NOW);
		const host = await seat(code, 'dev-host');
		const act = (type: PlainAction) => hostAction(code, host.id, { type }, NOW);
		const snapNow = async () => (await loadRoom(code))!;
		const send = async (id: string, body: Record<string, unknown>) => {
			const snap = await snapNow();
			expect(await submit(snap, id, { ...body, phaseId: snap.room.phaseId }, NOW)).toBeNull();
			await advanceRoom(code, NOW);
		};
		const chat = async () => {
			const { room, players, subs } = await snapNow();
			return viewFor(room, players, subs, { player: host.id }, NOW).wolf!.chat?.map((m) => m.text) ?? null;
		};
		await act('switch');
		await hostAction(code, host.id, { type: 'settings', changes: { rounds: 1 } }, NOW);
		await act('start');
		const { playing, wolves } = (await snapNow()).room.state.wolf!;
		await act('goOn');
		for (const [i, id] of playing.entries()) await send(id, { type: 'clue', text: `${'vwxy'[i]}q` });
		await act('goOn');
		await send(host.id, { type: 'say', text: 'before' });
		await act('toVote');
		for (const id of playing) await send(id, { type: 'vote', picks: [id === wolves[0] ? playing.find((p) => p !== id)! : wolves[0]] });
		expect((await snapNow()).room.state.phase).toBe('guess');
		const sheep = playing.find((id) => id !== wolves[0])!;
		await send(sheep, { type: 'say', text: 'one' });
		await send(wolves[0], { type: 'guess', text: 'zzz' });
		// The room votes on the guess first, with the same chat.
		expect((await snapNow()).room.state.phase).toBe('check');
		expect(await chat()).toEqual(['one']);
		await hostAction(code, host.id, { type: 'closeVote' }, NOW);
		expect((await snapNow()).room.state.phase).toBe('result');
		expect(await chat()).toEqual(['one']);
		await send(wolves[0], { type: 'say', text: 'two' });
		expect(await chat()).toEqual(['one', 'two']);
		await act('next');
		expect(await chat()).toBeNull();
		expect((await snapNow()).subs).toEqual([]);
	});
});

describe('the chat after a Sheeple game', () => {
	it('lasts through the awards, and is gone with the next game', async () => {
		for (const n of [1, 2, 3]) await joinRoom(code, `dev-${n}`, who(`P${n}`), false, NOW);
		const host = await seat(code, 'dev-host');
		const act = (type: PlainAction) => hostAction(code, host.id, { type }, NOW);
		const snapNow = async () => (await loadRoom(code))!;
		const send = async (id: string, body: Record<string, unknown>) => {
			const snap = await snapNow();
			expect(await submit(snap, id, { ...body, phaseId: snap.room.phaseId }, NOW)).toBeNull();
			await advanceRoom(code, NOW);
		};
		const said = async () => (await snapNow()).subs.filter((s) => s.item.startsWith('say:')).map((s) => s.value);
		await act('start');
		for (const id of (await snapNow()).room.state.sheeple!.playing) await send(id, { type: 'answer', text: 'same' });
		await act('toVote');
		await act('end');
		await send(host.id, { type: 'say', text: 'one' });
		await act('awards');
		await act('done');
		expect((await snapNow()).room.state.phase).toBe('over');
		expect(await said()).toEqual(['one']);
		await send(host.id, { type: 'say', text: 'two' });
		expect(await said()).toEqual(['one', 'two']);
		await act('again');
		expect(await said()).toEqual([]);
	});
});

describe('words', () => {
	it('do not repeat until all have been used', async () => {
		for (const n of [1, 2, 3]) await joinRoom(code, `dev-${n}`, who(`P${n}`), false, NOW);
		const host = await seat(code, 'dev-host');
		await hostAction(code, host.id, { type: 'switch' }, NOW);
		await hostAction(code, host.id, { type: 'start' }, NOW);
		const dealt = [(await loadRoom(code))!.room.state.wolf!.word];
		for (let i = 1; i < 1000; i++) {
			await hostAction(code, host.id, { type: 'skip' }, NOW);
			dealt.push((await loadRoom(code))!.room.state.wolf!.word);
		}
		expect(new Set(dealt).size).toBe(1000);
	}, 60_000);
	it('come up in a different order in each room', async () => {
		const orders = [];
		for (const device of ['x', 'y']) {
			const room = await createRoom('sheeple', `${device}-host`, who('Ava'), NOW);
			for (const n of [1, 2, 3]) await joinRoom(room, `${device}-${n}`, who(`P${n}`), false, NOW);
			const host = await seat(room, `${device}-host`);
			await hostAction(room, host.id, { type: 'start' }, NOW);
			for (let i = 0; i < 5; i++) await hostAction(room, host.id, { type: 'skip' }, NOW);
			orders.push((await loadRoom(room))!.room.state.used);
		}
		expect(orders[0]).toHaveLength(6);
		expect(orders[0]).not.toEqual(orders[1]);
	});
	it('are brought up to date in a database that already has the old ones', async () => {
		const client = await db();
		await client.execute("UPDATE meta SET value = 'old' WHERE key = 'lists'");
		await client.execute("INSERT INTO questions (text) VALUES ('Name something old.')");
		await client.execute("UPDATE words SET category = 'Old', hint = 'Old', wolf_words = '[]' WHERE word = 'Umbrella'");
		await setUp(client);
		const questions = await client.execute('SELECT text FROM questions');
		expect(questions.rows.map((r) => r.text).sort()).toEqual([...QUESTIONS].sort());
		expect((await client.execute('SELECT id FROM words')).rows).toHaveLength(WORDS.length);
		const { rows } = await client.execute("SELECT * FROM words WHERE word = 'Umbrella'");
		expect(rows).toHaveLength(1);
		expect(rows[0].category).toBe('Things you carry');
		expect(JSON.parse(String(rows[0].wolf_words)).length).toBeGreaterThanOrEqual(9);
	});
	it('are not written again when nothing has changed', async () => {
		const client = await db();
		await client.execute("UPDATE words SET hint = 'kept' WHERE word = 'Umbrella'");
		await setUp(client);
		const { rows } = await client.execute("SELECT hint FROM words WHERE word = 'Umbrella'");
		expect(rows[0].hint).toBe('kept');
	});
});

describe('test players', () => {
	let host: string;
	const snap = async () => (await loadRoom(code))!;
	async function open(game: GameId) {
		code = await createRoom(game, `dev-${game}`, who('Ava'), NOW);
		host = (await snap()).room.state.hostId;
	}
	const act = (type: 'start' | 'goOn' | 'toVote') => hostAction(code, host, { type }, NOW);
	/** Test players move, then the room does. */
	async function turn() {
		await runTestPlayers(code, NOW, 1);
		await advanceRoom(code, NOW);
		return (await snap()).room.state;
	}
	beforeEach(() => open('sheeple'));
	it('fill the room up to the fewest needed, then join one at a time', async () => {
		expect(await addTestPlayers(code, host, NOW)).toBeNull();
		expect((await snap()).players).toHaveLength(4);
		await addTestPlayers(code, host, NOW);
		expect((await snap()).players).toHaveLength(5);
	});
	it('can be removed by the host', async () => {
		await addTestPlayers(code, host, NOW);
		const gone = (await snap()).players.find((p) => p.id !== host)!;
		expect(await hostAction(code, host, { type: 'remove', player: gone.id }, NOW)).toBeNull();
		await runTestPlayers(code, NOW, 1);
		expect((await snap()).players.map((p) => p.id)).not.toContain(gone.id);
		expect((await snap()).players).toHaveLength(3);
	});
	it('can only be added by the host', async () => {
		expect(await addTestPlayers(code, 'someone', NOW)).toBe('Only the host can do that.');
	});
	it('stay connected, and hand hosting back to a person', async () => {
		await addTestPlayers(code, host, NOW);
		const test = (await snap()).players.find((p) => p.id !== host)!;
		await hostAction(code, host, { type: 'makeHost', player: test.id }, NOW);
		await runTestPlayers(code, NOW + 20_000);
		const { room, players } = await snap();
		expect(room.state.hostId).toBe(host);
		expect(players.find((p) => p.id === test.id)!.lastSeen).toBe(NOW + 20_000);
	});
	it('answer and vote in Sheeple', async () => {
		await addTestPlayers(code, host, NOW);
		await act('start');
		await submit(await snap(), host, { type: 'answer', text: 'Zebra', phaseId: (await snap()).room.phaseId }, NOW);
		const state = await turn();
		expect(state.phase).toBe('match');
		expect(state.sheeple!.answers).toHaveLength(4);
		const other = state.sheeple!.answers.find((a) => a.player !== host)!;
		await hostAction(code, host, { type: 'match', a: other.text, b: 'Zebra' }, NOW);
		await act('toVote');
		await runTestPlayers(code, NOW, 1);
		const { room, subs } = await snap();
		if (room.state.phase === 'vote') expect(subs).toHaveLength(3);
	});
	it('play a whole round of Wolf', async () => {
		await open('wolf');
		await joinRoom(code, 'dev-2', { name: 'Bo', colour: 2 }, false, NOW);
		await addTestPlayers(code, host, NOW);
		await addTestPlayers(code, host, NOW);
		await act('start');
		const people = (await snap()).players.filter((p) => !p.deviceHash.startsWith('test:')).map((p) => p.id);
		const seen = new Set<string>();
		let said = 0;
		for (let i = 0; i < 40; i++) {
			const { room } = await snap();
			const { phase, wolf } = room.state;
			seen.add(phase);
			if (phase === 'result') break;
			for (const id of people) {
				const send = async (body: object) => submit(await snap(), id, { ...body, phaseId: room.phaseId }, NOW);
				if (phase === 'word') await send({ type: 'ready' });
				if (phase === 'clue' && wolf!.speaker === id) await send({ type: 'clue', text: ['Apple', 'Brick', 'Cloud', 'Drum'][said++] });
				if (phase === 'vote') await send({ type: 'vote', picks: [wolf!.playing.find((p) => p !== id)] });
				if (phase === 'check') for (const c of wolf!.close!) await send({ type: 'vote', id: c, same: true });
				if (phase === 'guess') await send({ type: 'guess', text: 'Nope' });
			}
			await turn();
			const after = (await snap()).room;
			if (after.phaseId === room.phaseId) {
				if (phase === 'talk') expect((await snap()).subs.length).toBeGreaterThanOrEqual(2);
				await act(phase === 'talk' ? 'toVote' : 'goOn');
			}
		}
		for (const phase of ['word', 'clue', 'talk', 'vote', 'result']) expect(seen).toContain(phase);
		const { clues } = (await snap()).room.state.wolf!;
		expect(Object.values(clues).flat().every(Boolean)).toBe(true);
	});
});
