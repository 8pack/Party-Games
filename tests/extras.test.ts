import { expect, test, type Page } from '@playwright/test';
import { PACK_LISTS } from '../src/lib/server/packs.ts';
import { create, device, join, SECOND } from './helpers.ts';

const shot = async (page: Page, name: string) => {
	if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
};
const floats = (page: Page) => page.locator('.floats span');

test('the lobby offers a QR code, sound and theme packs', async ({ browser }) => {
	const [host, sam, tv] = await Promise.all([device(browser), device(browser, SECOND), device(browser)]);
	await Promise.all([host, sam].map((p) => p.setViewportSize({ width: 390, height: 844 })));
	await tv.setViewportSize({ width: 1280, height: 720 });
	const code = await create(host, 'Ava', 'wolf');
	await Promise.all([join(sam, code, 'Sam'), tv.goto(`/tv/${code}`)]);
	const qr = { name: `QR code to join room ${code}` };
	await expect(tv.getByRole('img', qr)).toBeVisible();
	await expect(host.getByRole('listitem')).toHaveCount(2);
	await Promise.all([shot(host, 'x-lobby-host'), shot(sam, 'x-lobby-player'), shot(tv, 'x-tv-join')]);
	// Even the widest code fits beside the QR code, on any phone.
	const strong = host.locator('.code strong');
	const real = (await strong.textContent())!;
	for (const text of ['WWWW', 'MMMM', real]) {
		await strong.evaluate((el, t) => void (el.firstChild!.nodeValue = t), text);
		for (const width of [320, 360, 381, 390]) {
			await host.setViewportSize({ width, height: 844 });
			expect(await host.evaluate(() => document.documentElement.scrollWidth), `${text} at ${width}`).toBeLessThanOrEqual(width);
		}
	}
	await host.getByRole('button', { name: /Or scan this/ }).click();
	await expect(host.getByRole('dialog').getByRole('img', qr)).toBeVisible();
	await shot(host, 'x-invite');
	await host.keyboard.press('Escape');

	// Everyone else can share the room too.
	await sam.evaluate(() =>
		Object.defineProperty(navigator, 'clipboard', {
			value: { writeText: async (text: string) => void ((window as unknown as { copied: string }).copied = text) },
			configurable: true
		})
	);
	await sam.getByRole('button', { name: 'Copy invite link' }).click();
	await expect(sam.getByRole('button', { name: 'Link copied' })).toBeVisible();
	expect(await sam.evaluate(() => (window as unknown as { copied: string }).copied)).toMatch(new RegExp(`/join/${code}$`));
	await sam.getByRole('button', { name: /Or scan this/ }).click();
	await expect(sam.getByRole('dialog').getByRole('img', qr)).toBeVisible();
	await sam.keyboard.press('Escape');

	// Turning sound on here shows in the menu, and it is remembered.
	await sam.getByRole('button', { name: 'Turn on sound' }).click();
	await expect(sam.getByRole('button', { name: 'Sound is on' })).toBeVisible();
	await sam.reload();
	await expect(sam.getByRole('button', { name: 'Sound is on' })).toBeVisible();
	await sam.getByRole('button', { name: 'Menu' }).click();
	await sam.getByRole('button', { name: 'Sound and vibration' }).click();
	await sam.getByLabel('Sound', { exact: true }).uncheck();
	await sam.keyboard.press('Escape');
	await expect(sam.getByRole('button', { name: 'Turn on sound' })).toBeVisible();
	await expect(host.getByRole('button', { name: 'Turn on sound' })).toBeVisible();

	await host.getByRole('button', { name: /Game settings/ }).click();
	const pack = (name: RegExp) => host.getByRole('checkbox', { name });
	await pack(/Caribbean/).click();
	await expect(pack(/A bit of everything/)).not.toBeChecked();
	await pack(/Family/).click();
	await expect(host.getByText(/For children, pick Family on its own/)).toBeVisible();
	await shot(host, 'x-packs-family');
	await pack(/A bit of everything/).click();
	await expect(pack(/A bit of everything/)).toBeChecked();
	await expect(host.getByRole('checkbox', { name: /Caribbean|Family/, checked: true })).toHaveCount(0);
	await shot(host, 'x-packs-all');
	await pack(/Food and drink/).click();
	await pack(/Caribbean/).click();
	await expect(pack(/Caribbean/)).toBeChecked();
	await expect(pack(/Food and drink/)).toBeChecked();
	await shot(host, 'x-packs');
	await host.getByRole('button', { name: 'Done' }).click();
	await expect(host.getByText(/^Food and drink \+ Caribbean · first to 8 points · 1 wolf/)).toBeVisible();
});

test('a themed game with reactions, ending with the awards', async ({ browser }) => {
	test.setTimeout(120_000);
	const names = ['Ava', 'Ben', 'Cleo', 'Dan'];
	const pages = await Promise.all(names.map((_, i) => device(browser, i % 2 ? SECOND : undefined)));
	const [host, ben] = pages;
	const tv = await device(browser);
	await tv.setViewportSize({ width: 1280, height: 720 });
	const problems: string[] = [];
	for (const p of [...pages, tv]) {
		p.on('pageerror', (e) => problems.push(String(e)));
		if (p !== tv) await p.setViewportSize({ width: 390, height: 844 });
	}
	const code = await create(host, 'Ava');
	await Promise.all(pages.slice(1).map((p, i) => join(p, code, names[i + 1])));
	await expect(host.getByRole('listitem')).toHaveCount(4);
	await expect(host.getByRole('button', { name: 'End-of-night awards' })).toHaveCount(0);
	await tv.goto(`/tv/${code}`);
	await host.getByRole('button', { name: /Game settings/ }).click();
	await host.getByRole('checkbox', { name: /Adults only/ }).click();
	await expect(host.getByRole('checkbox', { name: /A bit of everything/ })).not.toBeChecked();
	await expect(host.getByRole('checkbox', { name: /Adults only/ })).toBeChecked();
	await host.getByRole('button', { name: 'Done' }).click();
	await host.getByRole('button', { name: 'Start game' }).click();

	const title = host.getByRole('heading', { level: 1 });
	await expect(host.getByRole('textbox')).toBeVisible();
	const first = (await title.textContent())!;
	expect(PACK_LISTS.adults.sheeple).toContain(first);
	await expect(ben.getByRole('button', { name: 'Skip this question' })).toHaveCount(0);
	await host.getByRole('button', { name: 'Skip this question' }).click();
	await shot(host, 'x-skip');
	await host.getByRole('button', { name: 'Keep it' }).click();
	await expect(title).toHaveText(first);
	await host.getByRole('button', { name: 'Skip this question' }).click();
	await host.getByRole('button', { name: 'Yes, skip' }).click();
	await expect(title).not.toHaveText(first);
	expect(PACK_LISTS.adults.sheeple).toContain(await title.textContent());
	await expect(host.getByRole('group', { name: 'Send a reaction' })).toHaveCount(0);

	const second = (await title.textContent())!;
	for (const [i, p] of pages.entries()) {
		// Those on the other copy of the server get the new question a moment later.
		await expect(p.getByRole('heading', { level: 1 })).toHaveText(second);
		await p.getByRole('textbox').fill(i < 3 ? 'Wine' : 'Milk');
		await p.getByRole('button', { name: 'Lock it in' }).click();
	}
	await host.getByRole('button', { name: /vote|results/i }).first().click();
	await expect(ben.getByRole('heading', { name: /Dan is the Black Sheep/ })).toBeVisible();
	await expect(tv.getByRole('img', { name: `QR code to join room ${code}` })).toBeVisible();
	await ben.getByRole('button', { name: 'Laugh' }).click();
	// Everyone sees it, on both copies of the server.
	await Promise.all([host, pages[3], tv, ben].map((p) => expect(floats(p).first()).toBeAttached()));
	await shot(ben, 'x-react');
	await shot(tv, 'x-tv-react');
	await expect(floats(tv)).toHaveCount(0);

	// A thumbs down stays on when the page reloads, and lands on the list.
	await ben.getByRole('button', { name: 'See the results' }).click();
	const question = (await ben.locator('.asked').textContent())!;
	await ben.getByRole('button', { name: 'Not a good question?' }).click();
	const thanks = ben.getByRole('button', { name: /Thanks, we'll look at this question/ });
	await expect(thanks).toBeVisible();
	await shot(ben, 'x-thumb');
	await ben.reload();
	await ben.getByRole('button', { name: 'See the results' }).click();
	await expect(thanks).toBeVisible();
	const list = await ben.context().newPage();
	await list.goto('/thumbs-down');
	await expect(list.getByText(question)).toBeVisible();
	await shot(list, 'x-thumbs-list');
	await list.close();

	await host.getByRole('button', { name: 'Menu' }).click();
	await host.getByRole('button', { name: 'End game' }).click();
	await host.getByRole('button', { name: 'End game' }).last().click();
	await expect(ben.getByText('Game over after 1 round')).toBeVisible();
	await shot(host, 'x-over');
	await host.getByRole('button', { name: 'End-of-night awards' }).click();
	for (const p of pages) await expect(p.getByText('Became the Black Sheep once')).toBeVisible();
	for (const p of [...pages, tv]) await expect(p.getByText('Sheeple: 1 match, 1 round')).toBeVisible();
	await expect(tv.getByText('Most often the Black Sheep')).toBeVisible();
	await ben.waitForTimeout(2500); // they arrive one at a time
	await Promise.all([shot(ben, 'x-awards'), shot(host, 'x-awards-host'), shot(tv, 'x-tv-awards')]);
	await ben.evaluate(() => Object.assign(navigator, { share: undefined }));
	await ben.evaluate(() => {
		Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
		Object.defineProperty(navigator, 'clipboard', {
			value: { writeText: async (text: string) => void ((window as unknown as { copied: string }).copied = text) },
			configurable: true
		});
	});
	await ben.getByRole('button', { name: 'Share the awards' }).click();
	await expect(ben.getByText('Copied. Paste it into your group chat.')).toBeVisible();
	expect(await ben.evaluate(() => (window as unknown as { copied: string }).copied)).toContain('Most often the Black Sheep: Dan (became the Black Sheep once)');
	await host.getByRole('button', { name: 'Done' }).click();
	await expect(ben.getByText('Game over after 1 round')).toBeVisible();
	await host.getByRole('button', { name: 'Play again' }).click();
	await expect(host.getByRole('button', { name: 'End-of-night awards' })).toBeVisible();
	expect(problems).toEqual([]);
});
