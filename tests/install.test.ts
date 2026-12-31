import { expect, test } from '@playwright/test';
import { create, device } from './helpers.ts';

test('has everything a phone needs to install it', async ({ page, request }) => {
	await page.goto('/');
	const link = await page.locator('link[rel=manifest]').getAttribute('href');
	const manifest = await (await request.get(link!)).json();
	expect(manifest).toMatchObject({ name: 'Party Games', display: 'standalone', start_url: '/' });
	const apple = await page.locator('link[rel=apple-touch-icon]').getAttribute('href');
	const sizes = [...manifest.icons.map((i: { src: string; sizes: string }) => [i.src, parseInt(i.sizes)]), [apple, 180]];
	expect(sizes).toHaveLength(4);
	for (const [src, size] of sizes) {
		const real = await page.evaluate(async (url) => {
			const image = await createImageBitmap(await (await fetch(url)).blob());
			return [image.width, image.height];
		}, src);
		expect(real, src).toEqual([size, size]);
	}
	const cdp = await page.context().newCDPSession(page);
	const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
	// Private windows can't install anything, which is how tests run.
	expect(installabilityErrors.map((e) => e.errorId).filter((id) => id !== 'in-incognito')).toEqual([]);
});

test('without a connection, a friendly page, then straight back to your seat', async ({ browser }) => {
	const page = await device(browser);
	const code = await create(page, 'Ava', 'wolf');
	await page.evaluate(() => navigator.serviceWorker.ready.then(() => null));
	await expect.poll(() => page.evaluate(() => caches.keys().then((k) => k.length))).toBe(1);
	await page.reload();
	await expect(page.getByText('In the room')).toBeVisible();
	await page.context().setOffline(true);
	await page.reload();
	await expect(page.getByRole('heading', { name: 'You need a connection to play' })).toBeVisible();
	if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/offline.png` });
	await page.context().setOffline(false);
	await expect(page.getByText('In the room')).toBeVisible();
	expect(page.url()).toContain(code);
	// Only that page is ever stored: no rooms and no server replies.
	const stored = await page.evaluate(async () => {
		const names = await caches.keys();
		const found = await Promise.all(names.map(async (n) => (await caches.open(n)).keys()));
		return found.flat().map((r) => new URL(r.url).pathname);
	});
	expect(stored).toEqual(['/offline.html']);
});

test('offers a new version on the home screen, but never in a room', async ({ browser }) => {
	const page = await device(browser);
	await page.context().route('**/_app/version.json', (r) => r.fulfill({ json: { version: 'newer' } }));
	await page.goto('/');
	await expect(page.getByText('A new version is ready.')).toBeVisible();
	if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/update.png` });
	await create(page, 'Ava', 'wolf');
	let loads = 0;
	page.on('load', () => loads++);
	await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
	await page.getByRole('button', { name: 'In person' }).click();
	await expect(page.getByText('Same room.')).toBeVisible();
	await page.waitForTimeout(1500);
	expect(loads).toBe(0);
	await expect(page.getByText('A new version is ready.')).toHaveCount(0);
});

test('iPhones get the install tip once', async ({ browser }) => {
	const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';
	const context = await browser.newContext({ baseURL: 'http://localhost:4301', userAgent: iphone, viewport: { width: 390, height: 844 } });
	const page = await context.newPage();
	await page.goto('/');
	const tip = page.getByText('Add to Home Screen');
	await expect(tip).toBeVisible();
	if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/tip.png`, fullPage: true });
	await page.getByRole('button', { name: 'Got it' }).click();
	await expect(tip).toHaveCount(0);
	await page.reload();
	await expect(page.getByRole('button', { name: 'Join' })).toBeVisible();
	await expect(tip).toHaveCount(0);
	const other = await device(browser);
	await other.goto('/');
	await expect(other.getByRole('button', { name: 'Join' })).toBeVisible();
	await expect(other.getByText('Add to Home Screen')).toHaveCount(0);
});
