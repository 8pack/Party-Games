// One screen's live link to a room.
import type { Gone, RoomView } from '#lib/game/types.ts';
import { call, type Reply } from './api.ts';
import { rememberSeat } from './device.ts';
import { every } from './ticker.ts';

const LOST_AFTER = 5000; // routine reconnects take about a second and stay invisible
const HERE_EVERY = 15_000;
// A window left hidden this long stops saying it's here.
const HIDDEN_LIMIT = 2 * 60 * 60_000;
const SILENT_AFTER = 40_000; // the server pings every 15 seconds

export class RoomLink {
	view = $state.raw<RoomView | null>(null);
	gone = $state.raw<Gone | null>(null);
	idle = $state(false);
	lost = $state(false);
	/** How far the server's clock is ahead of this one, in ms. */
	skew = $state(0);

	private source: EventSource | null = null;
	private tries = 0;
	private heardAt = 0;
	private retry: ReturnType<typeof setTimeout> | undefined;
	private lostTimer: ReturnType<typeof setTimeout> | undefined;
	private hiddenAt = 0;
	private queue: Promise<unknown> = Promise.resolve();
	private url: string;

	constructor(
		private code: string,
		/** Null for a TV. */
		private seat: string | null,
		view: RoomView | null
	) {
		this.view = view;
		this.url = `/api/rooms/${code}`;
	}

	/** Starts, and returns a function that stops everything. */
	start(): () => void {
		const visible = () => {
			if (!document.hidden) return this.open();
			// Hidden is not gone: the stream closes to save the allowance, but the seat stays warm.
			// A tab that really closes, or a phone that goes to sleep, stops saying so by itself.
			this.close();
			this.hiddenAt = Date.now();
			this.sayHere();
		};
		const hide = () => this.close();
		const online = () => this.open();
		document.addEventListener('visibilitychange', visible);
		window.addEventListener('pagehide', hide);
		window.addEventListener('pageshow', visible);
		window.addEventListener('online', online);
		const stop = every(HERE_EVERY, () => this.tick());
		visible();
		return () => {
			stop();
			document.removeEventListener('visibilitychange', visible);
			window.removeEventListener('pagehide', hide);
			window.removeEventListener('pageshow', visible);
			window.removeEventListener('online', online);
			this.close();
		};
	}

	/** Connects, replacing any connection there is. */
	open = () => {
		this.close();
		if (this.gone || this.idle || document.hidden) return;
		this.waiting();
		this.heardAt = Date.now();
		const source = new EventSource(`${this.url}/events${this.seat === null ? '' : `?seat=${encodeURIComponent(this.seat)}`}`);
		this.source = source;
		source.addEventListener('view', (e) => {
			this.heard();
			this.show(JSON.parse(e.data));
		});
		source.addEventListener('ping', () => this.heard());
		source.addEventListener('gone', (e) => {
			this.gone = JSON.parse(e.data);
			this.close();
		});
		source.addEventListener('idle', () => {
			this.idle = true;
			this.close();
		});
		source.onerror = () => {
			this.waiting();
			// The browser retries by itself, unless the server answered with an error.
			if (source.readyState === EventSource.CLOSED) {
				clearTimeout(this.retry);
				this.retry = setTimeout(this.open, Math.min(15_000, 1000 * 2 ** this.tries++));
			}
		};
	};

	private tick() {
		if (this.gone || this.idle) return;
		if (document.hidden) {
			if (Date.now() - this.hiddenAt < HIDDEN_LIMIT) this.sayHere();
		} else if (Date.now() - this.heardAt > SILENT_AFTER) this.open();
		else this.sayHere();
	}

	private sayHere() {
		if (this.seat !== null && !this.gone) void call(`${this.url}/here`, { seat: this.seat });
	}

	private close() {
		this.source?.close();
		this.source = null;
		clearTimeout(this.retry);
		clearTimeout(this.lostTimer);
		this.lostTimer = undefined;
	}

	private waiting() {
		this.lostTimer ??= setTimeout(() => (this.lost = true), LOST_AFTER);
	}

	private heard() {
		this.heardAt = Date.now();
		this.tries = 0;
		this.lost = false;
		clearTimeout(this.lostTimer);
		this.lostTimer = undefined;
	}

	private show(view: RoomView) {
		// An action's reply and the stream can cross over: never go back to an older view.
		if (this.view && view.version < this.view.version) return;
		this.view = view;
		this.skew = view.now - Date.now();
		if (view.you) rememberSeat(this.code, view.you);
	}

	/** Sends an action. They go one at a time, so quick taps arrive in order. */
	act(type: string, data: Record<string, unknown> = {}): Promise<Reply<{ left?: true }>> {
		// The phase the tap was meant for, even if this waits behind another action.
		const phaseId = this.view?.phaseId;
		const send = async () => {
			const reply = await call<{ view?: RoomView; left?: true }>(`${this.url}/action`, {
				type,
				phaseId,
				...data
			});
			if (reply.ok && reply.data.view) this.show(reply.data.view);
			return reply;
		};
		const sent = this.queue.then(send);
		this.queue = sent;
		return sent;
	}

	async carryOn() {
		const reply =
			this.seat === null ? await call(`${this.url}/here`, { awake: true }) : await this.act('awake');
		if (!reply.ok && reply.status === 0) return;
		// If the seat has gone, the stream says why.
		this.idle = false;
		this.open();
	}
}
