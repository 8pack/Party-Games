/**
 * Calls back at a steady pace, even in a window nobody can see. Browsers slow a hidden page's own
 * timers to once a minute, but not a worker's. Returns a function that stops it.
 */
export function every(ms: number, tick: () => void): () => void {
	try {
		const url = URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${ms})`]));
		const worker = new Worker(url);
		URL.revokeObjectURL(url);
		worker.onmessage = tick;
		return () => worker.terminate();
	} catch {
		const timer = setInterval(tick, ms);
		return () => clearInterval(timer);
	}
}
