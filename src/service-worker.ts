// Makes the app installable, and shows a friendly page when there is no connection.
// It stores that one page and nothing else, so nobody ever gets an old version or an old room.
import { version } from '$app/env';
import { self } from '$app/service-worker';

type Waiting = Event & { waitUntil(work: Promise<unknown>): void };
type Opening = Event & { request: Request; respondWith(reply: Promise<Response>): void };

const CACHE = `offline-${version}`;
const PAGE = '/offline.html';

self.addEventListener('install', (event: Waiting) => {
	void self.skipWaiting();
	event.waitUntil(
		caches.open(CACHE).then((cache) => cache.add(new Request(PAGE, { cache: 'reload' })))
	);
});

self.addEventListener('activate', (event: Waiting) => {
	event.waitUntil(
		caches
			.keys()
			.then((names) => Promise.all(names.filter((n) => n !== CACHE).map((n) => caches.delete(n))))
	);
});

self.addEventListener('fetch', (event: Opening) => {
	// Everything but opening a page goes straight to the network, untouched.
	if (event.request.mode !== 'navigate') return;
	event.respondWith(
		fetch(event.request).catch(async () => (await caches.match(PAGE)) ?? Response.error())
	);
});
