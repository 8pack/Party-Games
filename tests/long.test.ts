import { expect, test } from '@playwright/test';
import { create, device, join, SECOND } from './helpers.ts';

// Takes over 6 minutes on purpose: streams end themselves at 280 seconds.
test('a room left open for 6 minutes never shows an error', async ({ browser }) => {
	test.setTimeout(420_000);
	const host = await device(browser);
	const code = await create(host, 'Ava');
	const sam = await device(browser, SECOND);
	await join(sam, code, 'Sam');
	const pages = [host, sam];
	let streams = 0;
	for (const p of pages) {
		p.on('request', (r) => void (r.url().includes('/events') && streams++));
		await p.evaluate(() => {
			const w = window as unknown as { seen: string[] };
			w.seen = [];
			new MutationObserver(() => {
				for (const bad of ['lost connection', 'Reconnecting', 'Still playing', 'host now'])
					if (document.body.innerText.includes(bad)) w.seen.push(bad);
			}).observe(document.body, { childList: true, subtree: true, characterData: true });
		});
	}
	await host.waitForTimeout(365_000);
	for (const p of pages)
		expect(await p.evaluate(() => (window as unknown as { seen: string[] }).seen)).toEqual([]);
	expect(streams).toBeGreaterThanOrEqual(2); // each reconnected once
	await expect(host.getByText('2 of 20 players')).toBeVisible();
});
