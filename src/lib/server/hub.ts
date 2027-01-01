// Live streams. All the streams for one room on this server copy share one database check.
import { dev } from '$app/env';
import { viewFor } from '../game/engine.ts';
import { inRoom, isConnected } from '../game/players.ts';
import { isReaction } from '../game/reactions.ts';
import { dueAt } from '../game/sheeple.ts';
import type { Gone, RoomView } from '../game/types.ts';
import { currentSnap, type Snapshot } from './rooms.ts';
import { runTestPlayers } from './testPlayers.ts';

export const IDLE_AFTER = 15 * 60_000;
const PLAYING_EVERY = 1000;
const WAITING_EVERY = 2000;

export type StreamEvent =
	| { event: 'view'; data: RoomView }
	| { event: 'gone'; data: Gone }
	| { event: 'idle'; data: null };

export interface Listener {
	/** Null for a TV, which has no seat. */
	player: string | null;
	device: string;
	/** Which version this stream last saw. */
	seen: string;
	openedAt: number;
	send(event: StreamEvent): void;
	/** Ends the stream. Always follows a final `gone` or `idle`, or a player who has dropped. */
	end(): void;
}

export const isIdle = ({ room }: Snapshot, now: number) => now - room.lastActionAt > IDLE_AFTER;

/** Why this device no longer has the seat, or null if it still does. */
export function whyGone(snap: Snapshot | null, player: string | null, device: string): Gone | null {
	if (!snap) return { reason: 'closed' };
	if (player === null) return null;
	const { game } = snap.room;
	const seat = snap.players.find((p) => p.id === player);
	if (!seat) return { reason: 'removed', game };
	if (seat.deviceHash !== device) return { reason: 'moved', game, name: seat.name };
	return seat.leftAt !== null ? { reason: 'left', game, name: seat.name } : null;
}

class Watcher {
	listeners = new Set<Listener>();
	private timer: ReturnType<typeof setTimeout> | undefined;
	private busy = false;
	private again = false;
	private stopped = false;

	constructor(private code: string) {}

	/** Check now, or as soon as the check in progress finishes. */
	async check() {
		if (this.busy) {
			this.again = true;
			return;
		}
		clearTimeout(this.timer);
		this.busy = true;
		let wait = WAITING_EVERY;
		try {
			do {
				this.again = false;
				wait = await this.look();
			} while (this.again && !this.stopped);
		} catch (error) {
			// Never log room contents: they hold secrets.
			console.error('Room check failed:', (error as { code?: string })?.code ?? 'unknown');
		} finally {
			this.busy = false;
			if (!this.stopped) this.timer = setTimeout(() => this.check(), wait);
		}
	}

	private async look(): Promise<number> {
		if (dev) await runTestPlayers(this.code, Date.now());
		const snap = await currentSnap(this.code, Date.now());
		const now = Date.now();
		const idle = !!snap && isIdle(snap, now);
		const mark = snap ? markOf(snap, now) : '';

		for (const listener of [...this.listeners]) {
			const gone = whyGone(snap, listener.player, listener.device);
			if (gone) {
				listener.send({ event: 'gone', data: gone });
				listener.end();
				continue;
			}
			const { room, players, subs } = snap!;
			if (listener.seen !== mark) {
				listener.seen = mark;
				listener.send({
					event: 'view',
					data: viewFor(
						room,
						players,
						subs,
						listener.player === null ? 'tv' : { player: listener.player },
						now
					)
				});
			}
			if (idle) {
				listener.send({ event: 'idle', data: null });
				listener.end();
			} else if (
				listener.player !== null &&
				!isConnected(players.find((p) => p.id === listener.player)!, now) &&
				now - listener.openedAt > 5000
			) {
				// The phone has stopped checking in. Vercel doesn't say when a browser goes away,
				// so without this the stream would run on, using up the monthly allowance.
				listener.end();
			}
		}
		if (!snap) return WAITING_EVERY;
		const { phase, settings } = snap.room.state;
		if (phase === 'lobby' || settings.mode === 'live') return WAITING_EVERY;
		// Look right when a timer is due, rather than up to a second later.
		const due = dueAt(snap.room) ?? 0;
		return due > now ? Math.min(PLAYING_EVERY, due - now) : PLAYING_EVERY;
	}

	stop() {
		this.stopped = true;
		clearTimeout(this.timer);
	}
}

/** Changes whenever any screen would look different. */
const markOf = ({ room, players, subs }: Snapshot, now: number) =>
	`${room.version}:${subs.reduce((n, s) => n + (isReaction(s.item) ? Number(s.value) : 0), 0)}:${inRoom(players)
		.map((p) => (isConnected(p, now) ? '1' : '0'))
		.join('')}`;

const watchers = new Map<string, Watcher>();

export function listen(code: string, listener: Listener): () => void {
	let watcher = watchers.get(code);
	if (!watcher) watchers.set(code, (watcher = new Watcher(code)));
	watcher.listeners.add(listener);
	void watcher.check();
	return () => {
		watcher.listeners.delete(listener);
		if (watcher.listeners.size) return;
		watcher.stop();
		if (watchers.get(code) === watcher) watchers.delete(code);
	};
}

/** After an action: update everyone on this server copy straight away. */
export const poke = (code: string) => void watchers.get(code)?.check();
