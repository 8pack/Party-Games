import { expect, test, type Page } from '@playwright/test';
import { create, device, join, SECOND, setHidden, sql } from './helpers.ts';

test('six browsers on two server copies see each other within about 2 seconds', async ({ browser }) => {
	const host = await device(browser);
	const code = await create(host, 'Ava');
	const names = ['Marcus', 'Priya', 'Jo', 'Lena', 'Theo'];
	const pages = await Promise.all(names.map((_, i) => device(browser, i % 2 ? SECOND : undefined)));
	await Promise.all(pages.slice(0, 4).map((p, i) => join(p, code, names[i])));
	for (const p of pages.slice(0, 4)) await expect(p.getByText("You're in")).toBeVisible();
	await join(pages[4], code, 'Theo');
	await pages[4].waitForURL(/room/);
	const start = Date.now();
	for (const p of [host, ...pages])
		for (const name of ['Ava', ...names])
			await expect(p.getByRole('listitem').filter({ hasText: name })).toBeVisible();
	console.log(`everyone visible after ${Date.now() - start} ms`);
	expect(Date.now() - start).toBeLessThan(3000);
	await expect(host.getByText('6 of 20 players')).toBeVisible();
});

test('refreshing, and locking the phone for a minute, keep the seat', async ({ browser }) => {
	test.setTimeout(120_000);
	const host = await device(browser);
	const code = await create(host, 'Ava');
	const sam = await device(browser, SECOND);
	await join(sam, code, 'Sam');
	await expect(sam.getByText("You're in, Sam!")).toBeVisible();
	await sam.reload();
	await expect(sam.getByText("You're in, Sam!")).toBeVisible();

	// Asleep: hidden, and too suspended to say it's still here.
	await setHidden(sam, true);
	await sam.context().setOffline(true);
	const row = host.getByRole('listitem').filter({ hasText: 'Sam' });
	await expect(row.getByText('Reconnecting...')).toBeVisible({ timeout: 50_000 });
	await sam.waitForTimeout(15_000);
	await sam.context().setOffline(false);
	await setHidden(sam, false);
	await expect(row.getByText('Reconnecting...')).toBeHidden({ timeout: 4000 });
	await expect(sam.getByText("You're in, Sam!")).toBeVisible();
	await expect(host.getByText('2 of 20 players')).toBeVisible();
	await expect(host.getByRole('button', { name: 'Copy invite link' })).toBeVisible();
});

test('the same name on a second device asks, then moves the seat', async ({ browser }) => {
	const host = await device(browser);
	const code = await create(host, 'Ava');
	const phone = await device(browser);
	await join(phone, code, 'Sam');
	await expect(phone.getByText("You're in, Sam!")).toBeVisible();

	const laptop = await device(browser, SECOND);
	await join(laptop, code, 'sam');
	await expect(laptop.getByText('Is that you?')).toBeVisible();
	await laptop.getByRole('button', { name: 'Pick another name' }).click();
	await expect(laptop.getByLabel('Your name')).toHaveValue('');
	await laptop.getByLabel('Your name').fill('sam');
	await laptop.getByRole('button', { name: 'Join room' }).click();
	await laptop.getByRole('button', { name: "Yes, that's me" }).click();

	await expect(laptop.getByText("You're in, Sam!")).toBeVisible();
	await expect(phone.getByText("You're playing on another device")).toBeVisible();
	await expect(host.getByText('Sam switched devices')).toBeVisible();
	await expect(host.getByText('2 of 20 players')).toBeVisible();
	await phone.reload();
	await phone.getByRole('button', { name: 'Play on this one instead' }).click();
	await expect(phone.getByText("You're in, Sam!")).toBeVisible();
	await expect(laptop.getByText("You're playing on another device")).toBeVisible();
});

test('a host whose window is hidden stays the host', async ({ browser }) => {
	test.setTimeout(120_000);
	const host = await device(browser);
	const code = await create(host, 'Ava');
	const sam = await device(browser, SECOND);
	await join(sam, code, 'Sam');
	await expect(sam.getByText("You're in, Sam!")).toBeVisible();
	await setHidden(host, true);
	// Past the 40 seconds that count as dropped, and the 60 that pass hosting on.
	const ends = Date.now() + 75_000;
	while (Date.now() < ends) {
		await expect(sam.getByText('Reconnecting...')).toHaveCount(0);
		await expect(sam.getByText("You're the host now")).toHaveCount(0);
		await sam.waitForTimeout(1000);
	}
	await setHidden(host, false);
	await expect(host.getByRole('button', { name: 'Start game' })).toBeVisible();
});

test('when the host closes their tab, someone else becomes host', async ({ browser }) => {
	test.setTimeout(120_000);
	const host = await device(browser);
	const code = await create(host, 'Ava');
	const sam = await device(browser);
	const jo = await device(browser, SECOND);
	await join(sam, code, 'Sam');
	await expect(sam.getByText("You're in")).toBeVisible();
	await join(jo, code, 'Jo');
	await expect(jo.getByText("You're in")).toBeVisible();
	await host.context().close();
	await expect(sam.getByText("You're the host now")).toBeVisible({ timeout: 80_000 });
	await expect(jo.getByText('Sam is the host now')).toBeVisible();
	await sam.getByRole('button', { name: 'Got it' }).click();
	await expect(sam.getByRole('button', { name: 'Start game' })).toBeVisible();
});

test('host controls: settings, handing over, removing and closing', async ({ browser }) => {
	const host = await device(browser);
	const code = await create(host, 'Ava', 'wolf');
	const sam = await device(browser);
	const jo = await device(browser, SECOND);
	await join(sam, code, 'Sam');
	await expect(sam.getByText("You're in")).toBeVisible();
	await join(jo, code, 'Jo');
	await expect(jo.getByText("You're in")).toBeVisible();

	await host.getByRole('button', { name: 'Game settings' }).click();
	const more = host.getByRole('button', { name: 'Wolves: more' });
	await more.click();
	await more.click();
	await expect(host.getByText('Wolves know each other')).toBeVisible();
	await expect(host.getByText('so with 3 players there will be 1')).toBeVisible();
	await host.getByRole('button', { name: 'Done' }).click();
	// Never more than 1 for every 5 players, whatever the host picks.
	await expect(host.getByText('1 wolf ·', { exact: false })).toBeVisible();

	await host.getByRole('button', { name: 'Menu', exact: true }).click();
	await host.getByRole('button', { name: 'Players', exact: true }).click();
	await host.getByRole('dialog').getByRole('button', { name: 'Remove Jo' }).click();
	await host.getByRole('button', { name: 'Yes, remove' }).click();
	await expect(jo.getByText("You're out of the room")).toBeVisible();
	await jo.getByRole('link', { name: 'Join again' }).click();
	await jo.getByLabel('Your name').fill('Jo');
	await jo.getByRole('button', { name: 'Join room' }).click();
	await expect(jo.getByText("You're in, Jo!")).toBeVisible();

	await host.getByRole('button', { name: 'Make Sam the host' }).click();
	await expect(sam.getByText("You're the host now")).toBeVisible();
	await sam.getByRole('button', { name: 'Got it' }).click();
	await expect(host.getByText("You're in, Ava!")).toBeVisible();
	await sam.getByRole('button', { name: 'Menu', exact: true }).click();
	await sam.getByRole('button', { name: 'Close room' }).click();
	await sam.getByRole('button', { name: 'Close room' }).click();
	await expect(jo.getByText('This room has closed')).toBeVisible();
	await sam.waitForURL(/\/wolf$/);
});

test('codes for the other game, leaving and coming back', async ({ browser }) => {
	const host = await device(browser);
	const code = await create(host, 'Ava', 'wolf');
	const sam = await device(browser);
	await sam.goto('/sheeple');
	await sam.getByRole('button', { name: 'Join with a code' }).click();
	await sam.getByLabel('Room code').pressSequentially('bcdf');
	await expect(sam.getByText('No room uses that code')).toBeVisible();
	await sam.getByLabel('Room code').fill(code.toLowerCase());
	await expect(sam.getByText('That code is for a Wolf in the Wool room.')).toBeVisible();
	await sam.getByRole('link', { name: 'Go to Wolf in the Wool' }).click();
	await sam.getByLabel('Your name').fill('Sam');
	await sam.getByRole('button', { name: 'Join room' }).click();
	await expect(sam.getByText("You're in, Sam!")).toBeVisible();
	await sam.goto('/');
	await expect(sam.getByRole('link', { name: `Back to room ${code}` })).toBeVisible();
	await sam.goto(`/room/${code}`);
	await sam.getByRole('button', { name: 'Menu', exact: true }).click();
	await sam.getByRole('button', { name: 'Leave game' }).click();
	await sam.getByRole('button', { name: 'Leave game' }).click();
	await sam.waitForURL(/\/wolf$/);
	await expect(host.getByText('1 of 20 players')).toBeVisible();
	await sam.goto(`/join/${code}`);
	await expect(sam.getByText("You're in, Sam!")).toBeVisible();
	await expect(host.getByText('2 of 20 players')).toBeVisible();
});

test('an idle room asks "Still playing?", and the server going away shows a message', async ({ browser }) => {
	const host = await device(browser);
	const code = await create(host, 'Ava');
	await expect(host.getByText('1 of 20 players')).toBeVisible();
	await sql('UPDATE rooms SET last_action_at = ? WHERE code = ?', [Date.now() - 16 * 60_000, code]);
	await expect(host.getByText('Still playing?')).toBeVisible();
	await host.getByRole('button', { name: 'Tap to carry on' }).click();
	await expect(host.getByText('1 of 20 players')).toBeVisible();

	await host.context().setOffline(true);
	await setHidden(host, true);
	await setHidden(host, false);
	await expect(host.getByText("You've lost connection")).toBeVisible({ timeout: 8000 });
	await host.context().setOffline(false);
	await expect(host.getByText('1 of 20 players')).toBeVisible({ timeout: 20_000 });
});

test('nobody can share a colour, on the join form or later', async ({ browser }) => {
	const [host, sam, jo] = await Promise.all([1, 2, 3].map(() => device(browser)));
	const shot = async (page: Page, name: string) => {
		if (!process.env.SHOTS) return;
		for (const [end, width, height] of [['', 390, 844], ['-desk', 1280, 800], ['-small', 320, 568]] as const) {
			await page.setViewportSize({ width, height });
			expect.soft(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
			await page.screenshot({ path: `${process.env.SHOTS}/${name}${end}.png`, fullPage: true });
		}
	};
	const dot = (page: Page, name: string) => page.getByRole('radio', { name, exact: true });
	await host.goto('/wolf');
	await host.evaluate(() => localStorage.setItem('party-colour', '0'));
	const code = await create(host, 'Ava', 'wolf');
	// Both forms open at once, and both start on a colour that is taken.
	for (const p of [sam, jo]) {
		await p.goto('/');
		await p.evaluate(() => localStorage.setItem('party-colour', '0'));
		await p.goto(`/join/${code}`);
		await expect(p.getByRole('radio')).toHaveCount(40);
		const order = await p.locator('.colours .name').allTextContents();
		expect([order[0], order[1], ...order.slice(-2)]).toEqual(['Ocean', 'Blue', 'White', 'Grey']);
		await expect(dot(p, 'Yellow, taken')).toBeDisabled();
		await expect(p.getByText('Your colour: Yellow')).toHaveCount(0);
		await dot(p, 'Teal').check();
		await expect(p.getByText('Your colour: Teal')).toBeVisible();
	}
	await sam.getByLabel('Your name').fill('Sam');
	await sam.getByRole('button', { name: 'Join room' }).click();
	await expect(sam.getByText("You're in")).toBeVisible();
	await jo.getByLabel('Your name').fill('Jo');
	await jo.getByRole('button', { name: 'Join room' }).click();
	await expect(jo.getByText('Someone already has Teal. Check your colour, then try again.')).toBeVisible();
	await expect(dot(jo, 'Teal, taken')).toBeDisabled();
	await shot(jo, 'colours-join');
	// The form moves to any free colour, so settle on one that isn't needed below.
	await dot(jo, 'Ocean').check();
	await jo.getByRole('button', { name: 'Join room' }).click();
	await expect(jo.getByText("You're in")).toBeVisible();

	await sam.getByRole('button', { name: 'Change my name' }).click();
	await expect(dot(sam, 'Yellow, taken')).toBeDisabled();
	await expect(dot(sam, 'Teal')).toBeChecked();
	await shot(sam, 'colours-edit');
	await dot(sam, 'Grey').check();
	await sam.getByRole('button', { name: 'Save' }).click();
	await expect(sam.getByText("You're in")).toBeVisible();

	// Typing the code finds out which are taken too.
	const lena = await device(browser);
	await lena.goto('/wolf');
	await lena.getByRole('button', { name: 'Join with a code' }).click();
	await lena.locator('input').first().pressSequentially(code);
	await expect(dot(lena, 'Grey, taken')).toBeDisabled();
	await expect(dot(lena, 'Teal')).toBeEnabled();
});

for (const game of ['sheeple', 'wolf'] as const)
	test(`anyone in a ${game} lobby can learn how to play`, async ({ browser }) => {
		const names = ['Ava', 'Ben', 'Cleo', 'Dan'];
		const steps = game === 'wolf' ? 6 : 5;
		const pages = await Promise.all(names.map(() => device(browser)));
		const shot = async (page: Page, name: string) => {
			if (!process.env.SHOTS) return;
			for (const [end, width, height] of [['-desk', 1280, 800], ['-small', 320, 568], ['', 390, 844]] as const) {
				await page.setViewportSize({ width, height });
				expect.soft(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
				await page.screenshot({ path: `${process.env.SHOTS}/${name}${end}.png`, fullPage: true });
			}
		};
		const code = await create(pages[0], 'Ava', game);
		for (let i = 1; i < 4; i++) await join(pages[i], code, names[i]);
		await expect(pages[0].getByText('4 of 20 players')).toBeVisible();
		for (const [i, page] of pages.slice(0, 2).entries()) {
			if (!i) await shot(page, `how-${game}-lobby-host`);
			else await shot(page, `how-${game}-lobby-player`);
			await page.getByRole('button', { name: 'How to play' }).click();
			await expect(page.getByText(`Step 1 of ${steps}`)).toBeVisible();
			const choice = page.locator('.choice').first();
			await choice.click();
			await expect(choice).toHaveAttribute('aria-pressed', 'true');
			await expect(page.locator('.reply')).not.toBeEmpty();
			if (!i) await shot(page, `how-${game}-step`);
			for (let step = 2; step <= steps; step++) {
				await page.getByRole('button', { name: 'Next' }).click();
				await expect(page.getByText(`Step ${step} of ${steps}`)).toBeVisible();
				if (!i && step === 3) await shot(page, `how-${game}-step3`);
				if (step === steps) await expect(page.getByText(/^First to 8 (wool|points) wins$/)).toBeVisible();
				if (!i && step === steps) await shot(page, `how-${game}-last`);
			}
			await page.getByRole('button', { name: 'Previous' }).click();
			await expect(page.getByText(`Step ${steps - 1} of ${steps}`)).toBeVisible();
			await page.getByRole('button', { name: 'Next' }).click();
			await page.getByRole('button', { name: 'Got it' }).click();
			await expect(page.getByRole('button', { name: 'How to play' })).toBeVisible();
		}
		// Someone still reading is brought along when the game starts.
		await pages[1].getByRole('button', { name: 'How to play' }).click();
		await pages[0].getByRole('button', { name: 'Start game' }).click();
		await expect(pages[1].getByText(`Step 1 of ${steps}`)).toHaveCount(0);
		await expect(pages[1].getByText(/Round 1/).first()).toBeVisible();
	});

for (const game of ['sheeple', 'wolf'] as const) {
	test(`the host can remove someone from a ${game} lobby with the X`, async ({ browser }) => {
		const [host, jo, priya] = await Promise.all([device(browser), device(browser, SECOND), device(browser)]);
		const code = await create(host, 'Ava', game);
		await join(jo, code, 'Jo');
		await join(priya, code, 'Priya');
		await expect(host.getByRole('button', { name: /^Remove / })).toHaveCount(2);
		await expect(priya.getByRole('listitem')).toHaveCount(3);
		await expect(priya.getByRole('button', { name: /^Remove / })).toHaveCount(0);
		await host.getByRole('button', { name: 'Remove Jo' }).click();
		await expect(host.getByText('Remove Jo?')).toBeVisible();
		// On a short phone, it must not open behind the Start button.
		await host.getByRole('button', { name: 'Keep' }).click();
		await host.setViewportSize({ width: 390, height: 560 });
		await host.evaluate(() => scrollTo(0, 0));
		await host.getByRole('button', { name: 'Remove Jo' }).evaluate((b: HTMLElement) => b.click());
		const box = async (name: string) => (await host.getByRole('button', { name }).boundingBox())!;
		const [yes, dock] = [await box('Yes, remove'), await box('Start game')];
		expect(yes.y + yes.height).toBeLessThan(dock.y);
		if (process.env.SHOTS) await host.screenshot({ path: `${process.env.SHOTS}/kick-${game}.png` });
		await host.getByRole('button', { name: 'Keep' }).click();
		await expect(host.getByText('3 of 20 players')).toBeVisible();
		await host.getByRole('button', { name: 'Remove Jo' }).click();
		await host.getByRole('button', { name: 'Yes, remove' }).click();
		await expect(jo.getByText('The host removed you from this game.')).toBeVisible();
		await expect(host.getByText('2 of 20 players')).toBeVisible();
		await expect(priya.getByRole('listitem')).toHaveCount(2);
	});
}

test('anyone can tap their own name in the lobby to change it', async ({ browser }) => {
	const [host, sam] = await Promise.all([device(browser), device(browser, SECOND)]);
	const code = await create(host, 'Ava', 'wolf');
	await join(sam, code, 'Sam');
	await expect(host.getByText('2 of 20 players')).toBeVisible();
	for (const [page, other, from, to] of [
		[host, sam, 'Ava', 'Eva'],
		[sam, host, 'Sam', 'Samuel']
	] as const) {
		const mine = page.getByRole('listitem').filter({ hasText: from });
		if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/me-${from}.png` });
		await mine.getByRole('button', { name: 'Change your name' }).click();
		await page.getByLabel('Your name').fill(to);
		await page.getByRole('button', { name: 'Save' }).click();
		await expect(page.getByRole('listitem').filter({ hasText: to })).toContainText('You');
		await expect(other.getByRole('listitem').filter({ hasText: to })).toBeVisible();
		// Nobody else's name can be tapped.
		await expect(page.getByRole('button', { name: 'Change your name' })).toHaveCount(1);
	}
});

test('sits in the middle of a wide screen, but at the top in a room or on a phone', async ({ browser }) => {
	const page = await device(browser);
	const gaps = () =>
		page.evaluate(() => {
			const main = document.querySelector('main')!.getBoundingClientRect();
			const top = document.querySelector('.burger')?.closest('nav')?.getBoundingClientRect().bottom ?? 0;
			return [main.top + scrollY - top, document.documentElement.scrollHeight - main.bottom - scrollY];
		});
	const check = async (centred: boolean) => {
		await page.setViewportSize({ width: 1440, height: 1000 });
		const [above, below] = await gaps();
		if (centred) {
			expect(above).toBeGreaterThan(20);
			expect(Math.abs(above - below)).toBeLessThan(2);
		} else expect(above).toBeLessThan(2);
		// Too tall to fit: nothing is cut off at the top.
		await page.setViewportSize({ width: 1440, height: 300 });
		expect((await gaps())[0]).toBeGreaterThanOrEqual(0);
		await page.setViewportSize({ width: 390, height: 844 });
		expect((await gaps())[0]).toBeLessThan(2);
	};
	await page.goto('/');
	await check(true);
	await page.goto('/wolf');
	await check(true);
	await create(page, 'Ava', 'sheeple');
	await expect(page.getByText('In the room')).toBeVisible();
	await check(false);
	await expect(page.getByRole('button', { name: /test player/ })).toHaveCount(0);
	await page.getByRole('button', { name: 'How to play' }).click();
	await check(false);
	await page.getByRole('button', { name: 'Back to the lobby' }).click();
	await page.getByRole('button', { name: /Game settings/ }).click();
	await check(false);
	await page.getByRole('button', { name: 'Menu' }).click();
	await page.getByRole('button', { name: 'Close room' }).click();
	await page.getByRole('button', { name: /^(Yes|Close)/ }).last().click();
	await page.goto('/room/BBBB');
	await check(true);
});
