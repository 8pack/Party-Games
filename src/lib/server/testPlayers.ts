// Pretend players, so one person can try a whole game. Only `npm run dev` uses this file.
import { randomInt } from 'node:crypto';
import { freeColour } from '../game/names.ts';
import { inRoom, isConnected } from '../game/players.ts';
import { canReact, isReaction, REACTIONS } from '../game/reactions.ts';
import { GAMES } from '../game/settings.ts';
import type { Player } from '../game/types.ts';
import { db } from './db.ts';
import { hostAction, joinRoom, loadRoom, submit, type Snapshot } from './rooms.ts';
import { WORDS } from './schema.ts';

const NAMES = [
	'Ann', 'Ben', 'Cleo', 'Dan', 'Eve', 'Finn', 'Gus', 'Hana', 'Ivan', 'Jess',
	'Kai', 'Lola', 'Max', 'Nora', 'Omar', 'Priya', 'Quinn', 'Rosa', 'Sam', 'Tess'
];
// Some differ by a typo, to try matching.
const ANSWERS = [
	['Pizza', 'Piza', 'Chocolate'],
	['The beach', 'Teh beach', 'My bed'],
	['A dog', 'Dogs', 'A cat'],
	['Money', 'Mony', 'Sleep'],
	['Run away', 'Runaway', 'Scream']
];
const VAGUE = ['Nice', 'Popular', 'Usual', 'Interesting', 'Familiar', 'Everyday', 'Pleasant', 'Special'];
const STILL_HERE = 15_000;
/** Moves are spread out a little: each check, a player who has something to do does it this often. */
const CHANCE = 0.4;

const isTest = (p: Player) => p.deviceHash.startsWith('test:');
const one = <T>(list: T[]) => list[randomInt(list.length)];
const shuffled = <T>(list: T[]) =>
	list.map((item) => ({ item, at: randomInt(2 ** 40) })).sort((a, b) => a.at - b.at).map((x) => x.item);

/** Adds enough to start the game, or one more if there are enough already. Returns an error to show, or null. */
export async function addTestPlayers(code: string, by: string, now: number): Promise<string | null> {
	const snap = await loadRoom(code);
	if (snap?.room.state.hostId !== by) return 'Only the host can do that.';
	const here = inRoom(snap.players).length;
	const free = NAMES.map((name) => `${name} (test)`).filter((name) => !snap.players.some((p) => p.name === name));
	const taken = inRoom(snap.players).map((p) => p.colour);
	for (const name of free.slice(0, Math.max(1, GAMES[snap.room.game].least - here))) {
		const colour = freeColour(taken);
		taken.push(colour);
		const joined = await joinRoom(code, `test:${name}`, { name, colour }, false, now);
		if ('error' in joined) return joined.error;
	}
	return null;
}

type Move = Record<string, unknown>;

/** What a test player could send now, best first. Empty when there is nothing to do. */
function movesFor({ room, players, subs }: Snapshot, id: string): Move[] {
	const { phase, sheeple, wolf, hostId } = room.state;
	const sent = (item: string) => subs.some((s) => s.player === id && s.item === item);
	if (sheeple?.playing.includes(id)) {
		if (phase === 'answer' && !sent('')) {
			const [most, typo, other] = ANSWERS[room.phaseId % ANSWERS.length];
			return [{ type: 'answer', text: one([most, most, most, typo, other]) }];
		}
		if (phase === 'vote' && id !== hostId) {
			const match = sheeple.merges.find((m) => !sent(m.id));
			return match ? [{ type: 'vote', id: match.id, same: randomInt(4) > 0 }] : [];
		}
	}
	if (wolf?.playing.includes(id)) {
		const isWolf = wolf.wolves.includes(id);
		if (phase === 'word' && !sent('ready')) return [{ type: 'ready' }];
		if (phase === 'clue' && wolf.speaker === id && !sent('clue')) {
			const hints = WORDS.find(([word]) => word === wolf.word)?.[2] ?? [];
			const known = isWolf ? [wolf.given[id] ?? ''].filter(Boolean) : shuffled(hints);
			return [...known, ...shuffled(VAGUE)].map((text) => ({ type: 'clue', text }));
		}
		const others = inRoom(players).filter((p) => p.id !== id && wolf.playing.includes(p.id));
		if (phase === 'talk' && others.length && !subs.some((s) => s.player === id && s.item.startsWith('say:')))
			return [{ type: 'say', text: `I'm not sure about ${one(others).name}.` }];
		if (phase === 'vote' && !sent('vote')) {
			const picks = shuffled(others.map((p) => p.id)).slice(0, wolf.wolves.length);
			return picks.length ? [{ type: 'vote', picks }] : [];
		}
		if (phase === 'check' && id !== hostId) {
			const guess = wolf.close?.find((c) => c !== id && !sent(`same:${c}`));
			return guess ? [{ type: 'vote', id: guess, same: randomInt(4) > 0 }] : [];
		}
		if (phase === 'guess' && wolf.caught.includes(id) && !sent('guess'))
			return [{ type: 'guess', text: one([wolf.word, `${wolf.word.slice(0, -1)}${wolf.word.at(-2)}`, 'Umbrella']) }];
	}
	if (canReact(phase) && !subs.some((s) => s.player === id && isReaction(s.item)))
		return [{ type: 'react', which: randomInt(REACTIONS.length) }];
	return [];
}

/** Keeps test players connected and has them take their turns. */
export async function runTestPlayers(code: string, now: number, chance = CHANCE) {
	const snap = await loadRoom(code);
	const tests = snap ? inRoom(snap.players).filter(isTest) : [];
	if (!snap || !tests.length) return;
	if (tests.some((p) => now - p.lastSeen > STILL_HERE))
		await (
			await db()
		).execute({
			sql: "UPDATE players SET last_seen = ? WHERE room_code = ? AND device_hash LIKE 'test:%' AND left_at IS NULL",
			args: [now, code]
		});

	// They can't run a game, so hosting goes straight back to a person.
	const { hostId } = snap.room.state;
	const person = snap.players.find((p) => !isTest(p) && isConnected(p, now));
	if (person && tests.some((p) => p.id === hostId))
		await hostAction(code, hostId, { type: 'makeHost', player: person.id }, now);

	for (const { id } of tests) {
		const moves = movesFor(snap, id);
		if (!moves.length || Math.random() >= chance) continue;
		for (const move of moves) {
			// An error means the clue was taken or gives the word away: try the next one.
			if (!(await submit(snap, id, { ...move, phaseId: snap.room.phaseId }, now))) break;
		}
	}
}
