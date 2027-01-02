import { expect, test, type Browser, type Page } from '@playwright/test';
import { create, device, join, SECOND, shot } from './helpers.ts';

const lockIn = async (page: Page, text: string) => {
	await page.getByRole('textbox').fill(text);
	await page.getByRole('button', { name: 'Lock it in' }).click();
};
/** Locks in one answer each, in order. The last one ends answering. */
const answerAll = (pages: Page[], texts: string[]) =>
	Promise.all(pages.map((p, i) => lockIn(p, texts[i])));

async function table(browser: Browser, names: string[]) {
	const pages = await Promise.all(names.map((_, i) => device(browser, i % 2 ? SECOND : undefined)));
	const problems: string[] = [];
	for (const p of pages) p.on('pageerror', (e) => problems.push(String(e)));
	const code = await create(pages[0], names[0]);
	for (let i = 1; i < pages.length; i++) {
		await join(pages[i], code, names[i]);
		await expect(pages[i].getByText("You're in")).toBeVisible();
	}
	return { pages, host: pages[0], code, problems };
}

test('a round with a typo, a drag, a vote and a Black Sheep', async ({ browser }) => {
	const { pages, host, problems } = await table(browser, ['Ava', 'Marcus', 'Priya', 'Jo', 'Lena', 'Theo']);
	const [, marcus, priya] = pages;
	const answersSeen: string[] = [];
	host.on('response', async (r) => {
		if (r.url().includes('/action')) answersSeen.push(await r.text().catch(() => ''));
	});
	await host.getByRole('button', { name: 'Start game' }).click();
	for (const p of pages) await expect(p.getByText(/shepherd this round/)).toBeVisible();

	// Someone else's answer must not move your page.
	await host.setViewportSize({ width: 390, height: 300 });
	await host.evaluate(() => window.scrollTo(0, 60));
	expect(await host.evaluate(() => window.scrollY)).toBeGreaterThan(0);
	await lockIn(marcus, 'zzsecret');
	await expect(host.getByText('1 of 6 locked in')).toBeVisible();
	expect(await host.evaluate(() => window.scrollY)).toBeGreaterThan(0);
	await host.setViewportSize({ width: 390, height: 844 });
	await lockIn(host, 'Towel');
	await host.getByRole('button', { name: 'Baa! at the slow ones' }).click();
	await expect(priya.getByText('Baa! The flock is waiting for you.')).toBeVisible();
	expect(answersSeen.join('')).not.toContain('zzsecret');
	await marcus.getByRole('button', { name: 'Change my answer' }).click();
	await lockIn(marcus, 'towel');
	await answerAll(pages.slice(2), ['Towl', 'Sunscreen', 'Sun cream', 'Snorkel']);

	await expect(host.getByText('Possible typo: Towl and Towel')).toBeVisible();
	await expect(priya.getByText('Ava is matching')).toBeVisible();
	await expect(priya.getByText('Possible typo')).toHaveCount(0);
	await shot(host, 'sheep-match');
	await host.getByRole('button', { name: 'Match them' }).click();
	// Matching moves the cards below, so let that finish before picking one up.
	await expect(host.getByText('Proposed: Towl → Towel')).toBeVisible();
	const card = (name: string) => host.locator('[data-key] button.face').filter({ hasText: name });
	const from = (await card('Sun cream').boundingBox())!;
	const to = (await card('Sunscreen').boundingBox())!;
	await host.mouse.move(from.x + 60, from.y + 20);
	await host.mouse.down();
	await host.mouse.move(from.x + 60, from.y + 5, { steps: 3 });
	await host.mouse.move(to.x + 60, to.y + 20, { steps: 8 });
	await expect(host.getByText('Drop to match')).toBeVisible();
	await host.mouse.up();
	await expect(priya.getByText(/Proposed: Sun ?cream → Sunscreen|Proposed: Sunscreen → Sun cream/)).toBeVisible();
	await host.getByRole('button', { name: 'Send 2 matches to vote' }).click();

	await expect(host.getByRole('button', { name: 'Same answer' })).toHaveCount(0);
	await expect(marcus.getByRole('timer')).toBeVisible();
	await host.getByRole('button', { name: 'Pause' }).click();
	await expect(marcus.getByText('Voting is paused. Talk it over!')).toBeVisible();
	await shot(marcus, 'sheep-vote');
	for (const p of pages.slice(1)) {
		await p.getByRole('button', { name: 'Same answer' }).nth(0).click();
		await p.getByRole('button', { name: 'Same answer' }).nth(1).click();
	}
	await expect(host.getByText('5 yes, 0 no')).toHaveCount(2);
	await marcus.getByRole('button', { name: 'Different' }).nth(1).click();
	await expect(host.getByText('4 yes, 1 no')).toBeVisible();
	// 4 of 5 agree, so voting ends by itself as soon as it carries on.
	await host.getByRole('button', { name: 'Resume' }).click();

	await expect(host.getByText('Theo is the Black Sheep!')).toBeVisible();
	await expect(pages[5].getByText("You're the Black Sheep!")).toBeVisible();
	await host.getByRole('button', { name: 'See the results' }).click();
	await expect(host.getByText('The flock says: Towel')).toBeVisible();
	await expect(host.getByText('Theo (Black Sheep)')).toBeVisible();
	await shot(host, 'sheep-results');
	await host.reload();
	await host.getByRole('button', { name: 'See the results' }).click();
	await host.getByRole('button', { name: 'Next round' }).click();
	await marcus.getByRole('button', { name: /Your wool: 1 of 8/ }).click();
	await expect(marcus.getByRole('heading', { name: 'Scoreboard' })).toBeVisible();
	await expect(marcus.getByText('First to 8 wool wins.')).toBeVisible();
	await expect(marcus.locator('.score').filter({ hasText: 'Theo' })).toContainText('Black Sheep');
	expect(problems).toEqual([]);
});

test('a full game to 8 with 4 players, a late joiner, a tie and a winner', async ({ browser }) => {
	test.setTimeout(180_000);
	const { pages, host, code, problems } = await table(browser, ['Ava', 'Marcus', 'Priya', 'Jo']);
	const [, marcus] = pages;
	await host.getByRole('button', { name: 'Start game' }).click();
	const finish = async (button: string) => {
		await host.getByRole('button', { name: 'Show results' }).click();
		const reveal = host.getByRole('button', { name: 'See the results' });
		const next = host.getByRole('button', { name: button });
		await expect(reveal.or(next)).toBeVisible();
		if (await reveal.isVisible()) await reveal.click();
		await next.click();
	};
	// Ava and Marcus win every round, and Jo or Priya now and then.
	for (let round = 1; round <= 8; round++) {
		await expect(host.getByText(`Round ${round}`)).toBeVisible();
		await answerAll(pages, ['Flock', 'flock', round % 2 ? 'flock' : 'odd', round % 2 ? 'odd' : 'flock']);
		if (round === 3) {
			const late = await device(browser);
			await join(late, code, 'Late');
			await expect(late.getByText('You made it!')).toBeVisible();
			await late.context().close();
			await host.getByRole('button', { name: 'Menu' }).click();
			await host.getByRole('button', { name: 'Players' }).click();
			await host.getByRole('button', { name: 'Remove Late' }).click();
			await host.getByRole('button', { name: 'Yes, remove' }).click();
			await expect(host.getByText('Late', { exact: true })).toHaveCount(0);
			await host.getByRole('button', { name: 'Menu', exact: true }).click();
		}
		await finish(round < 8 ? 'Next round' : "It's a tie! Carry on");
	}
	await expect(marcus.getByRole('heading', { name: "It's a tie!" })).toBeVisible();
	await shot(host, 'sheep-tie');
	await host.getByRole('button', { name: 'Ask the tiebreaker' }).click();
	await expect(marcus.getByText('Tiebreaker', { exact: true })).toBeVisible();
	await answerAll(pages, ['Flock', 'odd', 'flock', 'flock']);
	await finish('See who won');
	await expect(marcus.getByRole('heading', { name: 'Ava wins!' })).toBeVisible();
	await expect(host.getByRole('heading', { name: 'You win!' })).toBeVisible();
	// Everyone can talk about it afterwards.
	for (const [p, text] of [[marcus, 'Good game!'], [host, 'Same again?']] as const) {
		await p.getByLabel('Say something').fill(text);
		await p.getByRole('button', { name: 'Send' }).click();
		for (const other of pages) await expect(other.getByRole('log').getByText(text)).toBeVisible();
	}
	await shot(host, 'sheep-over');
	await shot(marcus, 'sheep-over-player');
	await expect(host.getByText('Game over after 9 rounds')).toBeVisible();
	await host.getByRole('button', { name: 'Play again' }).click();
	await expect(marcus.getByText('Waiting for the host to start')).toBeVisible();
	expect(problems).toEqual([]);
});

test('time running out sends what is typed, and skipping and ending work', async ({ browser }) => {
	test.setTimeout(120_000);
	const { pages, host } = await table(browser, ['Ava', 'Marcus', 'Priya', 'Jo']);
	const [, marcus, priya] = pages;
	const code = host.url().slice(-4);
	const status = await host.evaluate(
		async (c) =>
			(
				await fetch(`/api/rooms/${c}/action`, {
					method: 'POST',
					headers: { 'content-type': 'application/json' },
					body: JSON.stringify({ type: 'settings', phaseId: 1, changes: { answerTime: 15 } })
				})
			).status,
		code
	);
	expect(status).toBe(200);
	await host.getByRole('button', { name: 'Start game' }).click();
	await expect(marcus.getByRole('timer')).toBeVisible();
	const question = await host.getByRole('heading', { level: 1 }).textContent();
	await expect(marcus.getByRole('button', { name: 'Skip this question' })).toHaveCount(0);
	await host.getByRole('button', { name: 'Skip this question' }).click();
	await host.getByRole('button', { name: 'Yes, skip' }).click();
	await expect(marcus.getByRole('heading', { level: 1 })).not.toHaveText(question!);
	await marcus.getByRole('textbox').fill('typed only');
	await lockIn(priya, 'locked');
	await expect(host.getByText('Marcus: typed only')).toBeVisible({ timeout: 25_000 });
	await expect(host.locator('.blank')).toHaveText(/No answer from\s*A?\s*Ava \(You\s·\sHost\)\s*J?\s*Jo/);
	await host.getByRole('button', { name: 'Menu' }).click();
	await host.getByRole('button', { name: 'End game' }).click();
	await host.getByRole('button', { name: 'End game' }).click();
	await expect(marcus.getByRole('heading', { name: "It's a tie!" })).toBeVisible();
});

test('votes end when time runs out', async ({ browser }) => {
	const { pages, host } = await table(browser, ['Ava', 'Marcus', 'Priya', 'Jo']);
	await host.getByRole('button', { name: 'Start game' }).click();
	await answerAll(pages, ['Towel', 'towl', 'cat', 'dog']);
	await host.getByRole('button', { name: 'Match them' }).click();
	await host.getByRole('button', { name: 'Send 1 match to vote' }).click();
	const sent = Date.now();
	await pages[1].getByRole('button', { name: 'Same answer' }).click();
	await pages[2].getByRole('button', { name: 'Same answer' }).click();
	await expect(host.getByText('2 yes, 0 no')).toBeVisible();
	await expect(pages[3].getByText('The flock says: Towel')).toBeVisible({ timeout: 15_000 });
	const took = Date.now() - sent;
	expect(took).toBeGreaterThan(9_000);
	expect(took).toBeLessThan(13_500);
});

test('a whole game in person', async ({ browser }) => {
	const { pages, host, code, problems } = await table(browser, ['Ava', 'Marcus', 'Priya', 'Jo']);
	const [, marcus, priya] = pages;
	await host.getByRole('button', { name: 'In person' }).click();
	await expect(host.getByText('answers on paper')).toBeVisible();
	await host.getByRole('button', { name: 'Start game' }).click();
	await expect(marcus.getByText('Write your answer on paper')).toBeVisible();
	await expect(marcus.getByRole('textbox')).toHaveCount(0);
	await expect(marcus.getByRole('button', { name: /wool for/ })).toHaveCount(0);
	await priya.context().close(); // a phone that is put away stays in the game
	const wool = (name: string) => host.getByRole('button', { name: `+1 wool for ${name}` });
	const sheep = (name: string) => host.getByRole('button', { name: `Black Sheep: ${name}` });
	const next = host.getByRole('button', { name: 'Next question' });
	await sheep('Ava (You · Host)').click();
	await shot(host, 'sheep-live');
	await expect(marcus.getByText('0 wool, Black Sheep')).toBeVisible();
	for (let i = 1; i <= 8; i++) {
		await expect(host.getByText(`Round ${i} `)).toBeVisible();
		await wool('Ava (You · Host)').click();
		if (i > 1) await wool('Priya').click();
		await expect(wool(i > 1 ? 'Priya' : 'Ava (You · Host)')).toHaveAttribute('aria-pressed', 'true');
		await next.click();
	}
	// Ava has 8 but is the Black Sheep, so the game goes on.
	await expect(marcus.getByText('8 wool, Black Sheep')).toBeVisible();
	const late = await device(browser);
	await join(late, code, 'Late');
	await expect(late.getByText('Joins from the next question')).toBeVisible();
	await wool('Priya').click();
	await expect(wool('Priya')).toHaveAttribute('aria-pressed', 'true');
	await next.click();
	await expect(marcus.getByRole('heading', { name: 'Priya wins!' })).toBeVisible();
	await expect(host.getByText('Game over after 9 rounds')).toBeVisible();
	expect(problems).toEqual([]);
});

test('20 players on two server copies finish a game', async ({ browser }) => {
	test.setTimeout(240_000);
	const host = await device(browser);
	const code = await create(host, 'P1');
	const { colours } = await (await host.request.get(`/api/rooms/${code}`)).json();
	const spare = Array.from({ length: 40 }, (_, i) => i).filter((i) => !colours.includes(i));
	const others = await Promise.all(
		Array.from({ length: 19 }, async (_, i) => {
			const context = await browser.newContext({ baseURL: i % 2 ? SECOND : 'http://localhost:4301' });
			await context.request.get('/');
			const post = (path: string, data: object) =>
				context.request.post(`/api/rooms/${code}/${path}`, { data });
			const joined = await post('join', { name: `P${i + 2}`, colour: spare[i] });
			expect(joined.ok()).toBe(true);
			return { context, post };
		})
	);
	// Two of them have a real screen as well.
	const screens = await Promise.all([others[0], others[1]].map(({ context }) => context.newPage()));
	for (const s of screens) await s.goto(`/room/${code}`);
	await expect(host.getByText('20 of 20 players')).toBeVisible();
	await host.getByRole('button', { name: 'Start game' }).click();

	for (let round = 1; round <= 8; round++) {
		await expect(host.getByText(`Round ${round}`)).toBeVisible();
		const [me] = await Promise.all([
			others[2].post('action', { type: 'awake' }).then((r) => r.json()),
			lockIn(host, 'flock')
		]);
		const { phaseId } = me.view;
		// All at once. A different few stray each round, so only P1 is always right.
		const replies = await Promise.all(
			others.map((o, i) =>
				o.post('action', { type: 'answer', phaseId, text: i % 8 === round - 1 ? `stray ${i}` : 'Flock ' })
			)
		);
		expect(replies.every((r) => r.ok())).toBe(true);
		await host.getByRole('button', { name: 'Show results' }).click();
		await host.getByRole('button', { name: round < 8 ? 'Next round' : 'See who won' }).click();
	}
	for (const s of screens) await expect(s.getByRole('heading', { name: 'P1 wins!' })).toBeVisible();
	await expect(host.getByText('Game over after 8 rounds')).toBeVisible();
});
