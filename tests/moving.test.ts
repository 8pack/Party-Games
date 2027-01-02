import { expect, test, type Browser, type Page } from '@playwright/test';
import { create, device, join, SECOND } from './helpers.ts';

const SHOTS = process.env.SHOTS;
const shot = async (page: Page, name: string) => {
	if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
};
/** Checks nothing is cut off on the TV, at three sizes. */
async function fits(tv: Page, name: string) {
	for (const [end, width, height] of [['', 1280, 720], ['-hd', 1920, 1080], ['-laptop', 1024, 768]] as const) {
		await tv.setViewportSize({ width, height });
		const over = await tv.evaluate(() => {
			const { scrollWidth, scrollHeight } = document.documentElement;
			const main = document.querySelector('main')!;
			return [
				scrollWidth - window.innerWidth,
				scrollHeight - window.innerHeight,
				main.scrollHeight - main.clientHeight
			];
		});
		expect.soft(Math.max(...over), `${name}${end} overflows by ${over}`).toBeLessThanOrEqual(1);
		if (!end) await shot(tv, name);
	}
	await tv.setViewportSize({ width: 1280, height: 720 });
}
async function table(browser: Browser, names: string[], game: string) {
	const pages = await Promise.all(names.map((_, i) => device(browser, i % 2 ? SECOND : undefined)));
	const problems: string[] = [];
	for (const p of pages) p.on('pageerror', (e) => problems.push(String(e)));
	const code = await create(pages[0], names[0], game);
	for (let i = 1; i < pages.length; i++) {
		await join(pages[i], code, names[i]);
		await expect(pages[i].getByText("You're in")).toBeVisible();
	}
	const tv = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
	tv.on('pageerror', (e) => problems.push(String(e)));
	await tv.goto(`${SECOND}/tv/${code}`);
	await expect(tv.getByRole('heading', { name: code })).toBeVisible();
	return { pages, host: pages[0], tv, code, problems };
}
const menu = async (page: Page, ...items: string[]) => {
	await page.getByRole('button', { name: 'Menu', exact: true }).click();
	for (const name of items) await page.getByRole('button', { name }).click();
};

test('everyone moves both ways and keeps the code, with the TV following', async ({ browser }) => {
	test.setTimeout(120_000);
	const names = ['Ava', 'Marcus', 'Priya', 'Jo'];
	const { pages, host, tv, code, problems } = await table(browser, names, 'sheeple');
	const [, marcus, priya] = pages;
	await fits(tv, 'tv-join');
	const heard: string[] = [];
	tv.on('response', async (r) => {
		if (r.url().includes('/tv/')) heard.push(await r.text().catch(() => ''));
	});

	await host.getByRole('button', { name: 'Start game' }).click();
	await expect(tv.getByText(/is the shepherd/)).toBeVisible();
	await marcus.getByRole('textbox').fill('zzsecret');
	await marcus.getByRole('button', { name: 'Lock it in' }).click();
	await expect(tv.getByText('Locked in')).toHaveCount(1);
	await tv.reload();
	await expect(tv.getByText('Locked in')).toHaveCount(1);
	expect(heard.join('') + (await tv.content())).not.toContain('zzsecret');
	await fits(tv, 'tv-question');

	await menu(host, 'Change game', 'Wolf in the Wool');
	await expect(host.getByText('This ends the current game.')).toBeVisible();
	await shot(host, 'move-host');
	await host.getByRole('button', { name: 'Bring everyone' }).click();
	for (const p of pages.slice(1)) await expect(p.getByText('Now playing Wolf in the Wool')).toBeVisible();
	await shot(marcus, 'moved-player');
	await expect(host.getByText(`Everyone came along from Sheeple. The code is still ${code}.`)).toBeVisible();
	await expect(tv.getByText('Wolf in the Wool')).toBeVisible();
	await expect(tv.getByRole('heading', { name: code })).toBeVisible();

	await host.getByRole('button', { name: 'Start game' }).click();
	await expect(tv.getByText('Look at your card, and keep it secret')).toBeVisible();
	await fits(tv, 'tv-word');
	await menu(host, 'Change game', 'Sheeple', 'Bring everyone');
	for (const p of pages.slice(1)) await expect(p.getByText('Now playing Sheeple')).toBeVisible();

	// Two players go alone, which leaves too few to play either game.
	await menu(priya, 'More games', 'Wolf in the Wool');
	await expect(priya.getByText(`You can come back with the code ${code}.`)).toBeVisible();
	await priya.getByRole('button', { name: 'Leave and play Wolf in the Wool' }).click();
	await priya.waitForURL(/\/wolf$/);
	await menu(marcus, 'More games', 'Wolf in the Wool');
	await marcus.getByRole('button', { name: 'Leave and play Wolf in the Wool' }).click();
	await marcus.waitForURL(/\/wolf$/);
	await expect(host.getByText('2 of 20 players')).toBeVisible();
	await menu(host, 'Change game', 'Wolf in the Wool');
	await expect(host.getByText("You'll need 1 more player to start.")).toBeVisible();
	await shot(host, 'move-short');
	await host.getByRole('button', { name: 'Bring everyone' }).click();
	await expect(pages[3].getByText('Now playing Wolf in the Wool')).toBeVisible();
	await expect(pages[3].getByText('Waiting for 1 more player...')).toBeVisible();
	await menu(host, 'Change game', 'Sheeple', 'Bring everyone');
	await expect(pages[3].getByText('Now playing Sheeple')).toBeVisible();
	await expect(pages[3].getByText('Waiting for 2 more players...')).toBeVisible();
	await menu(host, 'Change game', 'Wolf in the Wool');
	// The host goes too, and hosting passes on.
	await expect(host.getByRole('button', { name: 'Go on my own' })).toBeVisible();
	await host.getByRole('button', { name: 'Go on my own' }).click();
	await host.waitForURL(/\/wolf$/);
	await expect(pages[3].getByText("You're the host now")).toBeVisible();
	expect(problems).toEqual([]);
});

test('the TV follows a Wolf round without giving anything away', async ({ browser }) => {
	test.setTimeout(120_000);
	const names = ['Ava', 'Marcus', 'Priya'];
	const { pages, host, tv, problems } = await table(browser, names, 'wolf');
	await host.getByRole('button', { name: 'Start game' }).click();
	const cards: string[] = [];
	for (const p of pages) {
		await p.getByRole('button', { name: /Tap to look/ }).click();
		cards.push((await p.locator('.card-face strong').textContent())!);
	}
	const wolf = cards.findIndex((c) => c.includes('wolf'));
	const word = cards.find((c) => !c.includes('wolf'))!;
	const safe = async () => expect(await tv.content()).not.toContain(word);
	await safe();
	for (const p of pages) await p.getByRole('button', { name: "I'm ready" }).click();
	for (let round = 1; round <= 2; round++) {
		for (const [i, p] of pages.entries()) {
			await expect(tv.getByText(`${names[i]}'s turn`)).toBeVisible();
			await p.getByLabel('Your clue').fill(`clue${i}${round}`);
			await p.getByRole('button', { name: 'Give clue' }).click();
		}
		await expect(tv.getByText(`Round ${round} is done`)).toBeVisible();
		await safe();
		if (round === 1) await host.getByRole('button', { name: 'Start clue round 2' }).click();
	}
	await fits(tv, 'tv-clues');
	await host.getByRole('button', { name: 'Talk it over' }).click();
	await expect(tv.getByText('Whose clues sounded like guesses?')).toBeVisible();
	await host.getByRole('button', { name: 'Go to the vote' }).click();
	for (const [i, p] of pages.entries()) {
		const pick = names[i === wolf ? (i + 1) % 3 : wolf];
		await p.locator('.tiles button').filter({ hasText: pick }).click();
		await p.getByRole('button', { name: `Vote for ${pick}` }).click();
		if (!i) {
			await expect(tv.getByText('1 of 3 votes in')).toBeVisible();
			await fits(tv, 'tv-vote');
		}
	}
	await expect(tv.getByText(`The room caught ${names[wolf]}`)).toBeVisible();
	await safe();
	await pages[wolf].getByLabel("What's the word?").fill('Teapot');
	await pages[wolf].getByRole('button', { name: 'Lock in guess' }).click();
	await expect(tv.getByText('Close enough to count?')).toBeVisible();
	await host.getByRole('button', { name: 'Close voting' }).click();
	await expect(tv.getByText(`The word was ${word}`)).toBeVisible();
	for (const p of pages) await expect(p.getByText(/^Category: /)).toBeVisible();
	await expect(tv.getByText(/The wolf was told: /)).toBeVisible();
	await host.getByRole('button', { name: 'Not a good word?' }).click();
	await expect(host.getByRole('button', { name: /Thanks, we'll look at this word/ })).toBeVisible();
	await fits(tv, 'tv-reveal');
	// What everyone said comes first. Each screen lasts 12 seconds.
	await expect(tv.getByText('What everyone said')).toBeVisible({ timeout: 15_000 });
	await fits(tv, 'tv-said');
	await expect(tv.getByText('The points so far')).toBeVisible({ timeout: 15_000 });
	await fits(tv, 'tv-points');
	await expect(host.getByRole('button', { name: 'Change game' })).toBeVisible();
	await host.getByRole('button', { name: 'Change game' }).click();
	await expect(host.getByRole('heading', { name: 'Change game' })).toBeVisible();
	expect(problems).toEqual([]);
});

test('sound is off until it is turned on, and stays on that device', async ({ browser }) => {
	const page = await device(browser);
	await page.addInitScript(() => {
		const w = window as unknown as { notes: number };
		w.notes = 0;
		const start = OscillatorNode.prototype.start;
		OscillatorNode.prototype.start = function (at) {
			w.notes++;
			start.call(this, at);
		};
		// The page turn is a recording.
		const begin = AudioBufferSourceNode.prototype.start;
		AudioBufferSourceNode.prototype.start = function (...at) {
			w.notes++;
			begin.apply(this, at);
		};
	});
	const notes = () => page.evaluate(() => (window as unknown as { notes: number }).notes);
	const problems: string[] = [];
	page.on('pageerror', (e) => problems.push(String(e)));
	await create(page, 'Ava', 'wolf');
	await menu(page, 'Sound and vibration');
	await expect(page.getByRole('button', { name: 'Wolf wins' })).toBeDisabled();
	await page.getByLabel('Sound', { exact: true }).check();
	await shot(page, 'sound');
	for (const name of ['Your turn', 'Baaa!', 'Time nearly up', 'Next step', 'Wolf caught', 'Sheep win', 'Wolf gets away', 'Wolf wins']) {
		const before = await notes();
		await page.getByRole('button', { name }).click();
		await expect.poll(notes, name).toBeGreaterThan(before);
	}
	expect(problems).toEqual([]);
	await page.reload();
	await menu(page, 'Sound and vibration');
	await expect(page.getByLabel('Sound', { exact: true })).toBeChecked();
	await page.getByRole('button', { name: 'Back to menu' }).click();
	await page.getByRole('button', { name: 'Show on a TV' }).click();
	await expect(page.getByRole('link', { name: 'Open the TV view' })).toHaveAttribute('href', /\/tv\/[A-Z]{4}$/);
	await shot(page, 'tv-panel');
});

test('the TV fits 20 players with long names and long answers', async ({ browser }) => {
	test.setTimeout(120_000);
	const { tv, problems, pages, code } = await table(browser, ['Ava', 'Marcus', 'Priya'], 'wolf');
	await pages[0].getByRole('button', { name: 'Start game' }).click();
	await expect(tv.getByText('Look at your card, and keep it secret')).toBeVisible();
	const real = await tv.evaluate(
		(url) =>
			new Promise<Record<string, unknown>>((done) => {
				const source = new EventSource(url);
				source.addEventListener('view', (e) => (source.close(), done(JSON.parse(e.data))));
			}),
		`/api/rooms/${code}/events`
	);
	const ids = Array.from({ length: 20 }, (_, i) => `p${i}`);
	const name = (i: number) => `Maximilian W ${String(i).padStart(3, '0')}`;
	const long = 'forty letters of a clue, that is a lot!!';
	const players = ids.map((id, i) => ({ id, name: name(i), colour: 0, connected: true, score: 100 - i }));
	const names = Object.fromEntries(ids.map((id, i) => [id, name(i)]));
	const wolf = {
		...(real.wolf as object), playing: ids, names, wolfCount: 5, ready: ids.slice(0, 9), rounds: 5, clueRound: 5,
		speaker: 'p19', clues: Object.fromEntries(ids.slice(0, 19).map((id) => [id, Array(5).fill(long)])),
		voting: { voted: ids.slice(0, 7), mine: null }, guessing: { caught: ids.slice(0, 5), done: [], mine: null },
		checking: { word: 'Sandcastle', paused: null, guesses: ids.slice(0, 5).map((id) => ({ id, text: long, yes: 9, no: 9, mine: null })) },
		counts: { by: Object.fromEntries(ids.map((id) => [id, 3])), total: 60, most: 100 },
		reveal: { wolves: ids.slice(0, 5), out: ids.slice(3, 8), caught: ids.slice(3, 5), right: [], voted: true },
		result: { word: 'Sandcastle', votes: {}, guesses: { p3: long, p4: long }, close: ['p3'], plus: { p1: 2 } }
	};
	const groups = ids.map((id) => ({ key: id, label: long, members: [{ player: id, text: long }], same: false }));
	const sheeple = {
		round: 9, question: 'Name something you would find at the bottom of a very old and very full school bag on a rainy day.',
		shepherd: 'p1', tiebreak: false, playing: ids, blackSheep: 'p2', names, standing: null, marks: { won: ids.slice(0, 9), blackSheep: 'p2' },
		answering: { locked: ids.slice(0, 9), mine: null, baas: 0 },
		board: { groups, matches: ids.slice(0, 6).map((id) => ({ id, from: long, to: long, group: id, yes: 9, no: 9, mine: null })), typos: [], blank: [] },
		voting: { voters: 20, need: 15, paused: null },
		result: { groups, won: 'p0', loner: 'p2', votedDown: [] },
		end: { winner: { id: 'p0', name: name(0) }, rounds: 12 }
	};
	let version = 1000;
	const show = async (game: 'wolf' | 'sheeple', phase: string) => {
		version++;
		const view = {
			...real, version, phaseId: version, game, phase, players, hostId: 'p1', phaseEndsAt: Date.now() + 40_000,
			settings: { ...(real.settings as object), goal: 8 }, wolf: null, sheeple: null, ...(game === 'wolf' ? { wolf } : { sheeple })
		};
		await tv.unroute('**/events');
		await tv.route('**/events', (r) =>
			r.fulfill({ contentType: 'text/event-stream', body: `retry: 60000\n\nevent: view\ndata: ${JSON.stringify(view)}\n\n` })
		);
		await tv.evaluate(() => window.dispatchEvent(new Event('online')));
		await expect(tv.locator('li').first()).toBeVisible();
		await tv.waitForTimeout(250);
		await fits(tv, `big-${game}-${phase}`);
	};
	for (const phase of ['word', 'clue', 'talk', 'vote', 'guess', 'check', 'spoken', 'point', 'reveal', 'result']) await show('wolf', phase);
	for (const phase of ['answer', 'match', 'vote', 'results', 'live', 'over']) await show('sheeple', phase);
	expect(problems).toEqual([]);
});

test('the lobby says how many more players it needs', async ({ browser }) => {
	const [host, marcus, priya, jo] = await Promise.all([1, 2, 3, 4].map(() => device(browser)));
	const code = await create(host, 'Ava', 'sheeple');
	await expect(host.getByText('Waiting for 3 more players. Sheeple needs at least 4 players.')).toBeVisible();
	await join(marcus, code, 'Marcus');
	await expect(marcus.getByText('Waiting for 2 more players...')).toBeVisible();
	await shot(marcus, 'lobby-player');
	await shot(host, 'lobby-host');
	await host.getByRole('button', { name: 'Menu', exact: true }).click();
	await shot(host, 'menu-host');
	await host.getByRole('button', { name: 'Menu', exact: true }).click();
	await join(priya, code, 'Priya');
	for (const p of [marcus, priya]) await expect(p.getByText('Waiting for 1 more player...')).toBeVisible();
	await join(jo, code, 'Jo');
	for (const p of [marcus, priya, jo]) await expect(p.getByText('Waiting for the host to start...')).toBeVisible();
	await expect(host.getByText(/Waiting for/)).toHaveCount(0);
	await expect(host.getByRole('button', { name: 'Start game' })).toBeEnabled();
	await menu(jo, 'Leave game');
	await jo.getByRole('button', { name: /^(Yes|Leave)/ }).last().click();
	await expect(marcus.getByText('Waiting for 1 more player...')).toBeVisible();
});
