import { listen, whyGone, type Listener, type StreamEvent } from '#lib/server/hub.ts';
import { readCode } from '#lib/server/request.ts';
import { loadRoom, touch, wakeRoom } from '#lib/server/rooms.ts';
import type { RequestHandler } from './$types';

// Vercel cuts the connection at 300 seconds. End it tidily first; the browser reconnects.
const END_AFTER = 280_000;
const PING_EVERY = 15_000;

export const GET: RequestHandler = async ({ params, url, request, locals }) => {
	const code = readCode(params.code);
	// Without a seat it's a TV, and gets only what everyone may see.
	const player = url.searchParams.get('seat');
	const { device } = locals;

	const now = Date.now();
	const snap = code ? await loadRoom(code) : null;
	if (snap && player !== null && !whyGone(snap, player, device)) {
		await wakeRoom(snap, now);
		await touch(code, player, device, now);
	}

	const encoder = new TextEncoder();
	let finish = () => {};
	const stream = new ReadableStream<Uint8Array>({
		start(controller) {
			let open = true;
			const write = (text: string) => {
				if (open) controller.enqueue(encoder.encode(text));
			};
			const listener: Listener = {
				player,
				device,
				seen: '',
				openedAt: now,
				send: ({ event, data }: StreamEvent) =>
					write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
				end: () => finish()
			};
			const ping = setInterval(() => write('event: ping\ndata: 0\n\n'), PING_EVERY);
			const limit = setTimeout(() => finish(), END_AFTER);
			let stop = () => {};
			finish = () => {
				if (!open) return;
				open = false;
				clearInterval(ping);
				clearTimeout(limit);
				stop();
				try {
					controller.close();
				} catch {
					// the browser closed it first
				}
			};
			request.signal.addEventListener('abort', finish);
			write('retry: 1000\n\n');
			stop = listen(code, listener);
		},
		cancel: () => finish()
	});

	return new Response(stream, {
		headers: {
			'content-type': 'text/event-stream',
			'cache-control': 'no-store',
			'x-accel-buffering': 'no'
		}
	});
};
