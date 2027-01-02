import { expect, request, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { COLOURS } from '../src/lib/game/names.ts';
import type { RoomView } from '../src/lib/game/types.ts';
import { create, device, join, SECOND, shot, SHOTS } from './helpers.ts';

const look = (page: Page) => page.getByRole('button', { name: /Tap to look/ }).first();
/** Exactly what the server sends this player. */
const viewOf = async (page: Page): Promise<RoomView> => {
	const reply = await page.evaluate(async () => {
		const res = await fetch(`/api/rooms/${location.pathname.slice(-4)}/action`, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ type: 'awake' })
		});
		return res.json();
	});
	return reply.view;
};

async function table(browser: Browser, names: string[]) {
	const pages = await Promise.all(names.map((_, i) => device(browser, i % 2 ? SECOND : undefined)));
	const problems: string[] = [];
	for (const p of pages) p.on('pageerror', (e) => problems.push(String(e)));
	const code = await create(pages[0], names[0], 'wolf');
	for (let i = 1; i < pages.length; i++) {
		await join(pages[i], code, names[i]);
		await expect(pages[i].getByText("You're in")).toBeVisible();
	}
	return { pages, host: pages[0], code, problems };
}
const settle = async (host: Page, changes: Record<string, unknown>) => {
	const { phaseId } = await viewOf(host);
	const res = await host.request.post(`/api/rooms/${host.url().slice(-4)}/action`, {
		data: { type: 'settings', phaseId, changes },
		headers: { origin: 'http://localhost:4301' }
	});
	expect(res.ok(), await res.text()).toBe(true);
};

/** Sorts the pages into the wolf's and the sheep's, and finds the word. */
async function roles(pages: Page[], names: string[]) {
	const seats = await Promise.all(
		pages.map(async (page, i) => ({ page, name: names[i], card: (await viewOf(page)).wolf!.card! }))
	);
	const wolves = seats.filter((s) => s.card.role === 'wolf');
	const sheep = seats.filter((s) => s.card.role === 'sheep');
	const first = sheep[0].card;
	return { wolves, sheep, word: first.role === 'sheep' ? first.word : '' };
}
/** Neither the page nor anything the server sends it may hold the word. */
async function keepsSecret(page: Page, word: string) {
	expect(JSON.stringify(await viewOf(page))).not.toContain(word);
	expect(await page.content()).not.toContain(word);
}

test('online: two rounds of cards, clues, talk, votes and a last guess', async ({ browser }) => {
	test.setTimeout(200_000);
	const names = ['Ava', 'Marcus', 'Priya', 'Jo'];
	const { pages, host, code, problems } = await table(browser, names);
	const tv = await device(browser);
	tv.on('pageerror', (e) => problems.push(String(e)));
	await tv.setViewportSize({ width: 1280, height: 720 });
	await tv.goto(`/tv/${code}`);
	const tvShot = (name: string) => SHOTS && tv.screenshot({ path: `${SHOTS}/tv-${name}.png` });
	await host.getByRole('button', { name: 'Start game' }).click();
	for (const p of pages) await expect(look(p)).toBeVisible();

	const play = async (round: number, caught: boolean, typo = false) => {
		for (const p of pages) await expect(p.getByText(`Round ${round}`, { exact: false }).first()).toBeVisible();
		const { wolves, sheep, word } = await roles(pages, names);
		expect([wolves.length, sheep.length]).toEqual([1, 3]);
		const wolf = wolves[0];
		await keepsSecret(wolf.page, word);

		await shot(sheep[0].page, 'word-hidden');
		await look(sheep[0].page).click();
		await expect(sheep[0].page.getByText(word, { exact: true })).toBeVisible();
		await shot(sheep[0].page, 'word-sheep');
		await sheep[0].page.getByRole('button', { name: /Tap to hide/ }).click();
		await expect(sheep[0].page.getByText(word, { exact: true })).toHaveCount(0);
		await look(wolf.page).click();
		await expect(wolf.page.getByText("You're the wolf")).toBeVisible();
		await shot(wolf.page, 'word-wolf');

		for (const p of pages) await p.getByRole('button', { name: "I'm ready" }).click();
		for (let clueRound = 1; clueRound <= 2; clueRound++) {
			await expect(host.getByText(`Clue round ${clueRound} of 2`)).toBeVisible();
			for (let turn = 0; turn < 4; turn++) {
				const at = names[(turn + round - 1) % 4];
				const page = pages[names.indexOf(at)];
				await expect(page.getByRole('heading', { name: 'Your turn' })).toBeVisible();
				const box = page.getByLabel('Your clue');
				const give = page.getByRole('button', { name: 'Give clue' });
				await box.fill(`the ${word}s`);
				if (at === wolf.name) {
					await expect(page.getByText("You can't use the secret word.")).toHaveCount(0);
					await expect(give).toBeEnabled();
				} else {
					await expect(page.getByText("You can't use the secret word.")).toBeVisible();
					await expect(give).toBeDisabled();
					await shot(page, 'clue-blocked');
				}
				const clue = `${at.toLowerCase()}ish${clueRound}`;
				if (turn === 1) {
					const before = names[(turn + round - 2) % 4];
					await box.fill(`very ${before.toUpperCase()}ISH${clueRound}!`);
					await expect(page.getByText(`${before} already said`)).toBeVisible();
					await expect(give).toBeDisabled();
					await shot(page, 'clue-repeat');
				}
				await box.fill(clue);
				if (turn === 2) {
					await shot(page, 'clue-mine');
					await shot(pages[names.indexOf(names[(turn + round) % 4])], 'clue-waiting');
				}
				if (turn === 2) {
					const other = pages[names.indexOf(names[(turn + round) % 4])];
					await expect(page.getByRole('button', { name: /^Baa!/ })).toHaveCount(0);
					await other.getByRole('button', { name: `Baa! at ${at}` }).click();
					await expect(page.getByText('Baa! The flock is waiting for you.')).toBeVisible();
					for (const p of [...pages, tv]) await expect(p.locator('.floats span').first()).toBeAttached();
					await expect(box).toHaveValue(clue);
					await shot(page, 'clue-baa');
					await expect(other.getByRole('button', { name: 'Baa! x1' })).toBeEnabled();
				}
				await give.click();
				for (const p of pages) await expect(p.getByText(clue)).toBeVisible();
			}
			await expect(host.getByText(`Round ${clueRound} is done`)).toBeVisible();
			await shot(host, 'clue-done');
			// The TV keeps the earlier clues up too.
			for (let n = 1; n <= clueRound; n++) await expect(tv.getByText(`marcusish${n}`)).toBeVisible();
			await tvShot('clues');
			for (const p of [...pages, tv]) await expect(p.getByText(/\b1 wolf\b/).first()).toBeVisible();
			if (clueRound === 1) await host.getByRole('button', { name: 'Start clue round 2' }).click();
		}
		await host.getByRole('button', { name: 'Talk it over' }).click();
		await wolf.page.getByLabel('Say something').fill('Not me!');
		await wolf.page.getByLabel('Say something').press('Enter');
		for (const p of pages) await expect(p.getByText('Not me!')).toBeVisible();
		await sheep[0].page.getByLabel('Say something').fill('Hmm, I am not so sure about that one.');
		await sheep[0].page.getByLabel('Say something').press('Enter');
		await expect(host.getByText('not so sure')).toBeVisible();
		const back = (p: Page, text: string) =>
			p.locator('.log > div').filter({ hasText: text }).evaluate((e) => getComputedStyle(e).backgroundColor);
		// The same person has the same colour on every screen, their own included.
		const shades = await Promise.all(pages.map((p) => back(p, 'Not me!')));
		const hex = await wolf.page.evaluate(() => localStorage.getItem('party-colour'));
		expect(new Set(shades).size).toBe(1);
		expect(shades[0]).toBe(`rgb(${[1, 3, 5].map((i) => parseInt(COLOURS[Number(hex)].hex.slice(i, i + 2), 16)).join(', ')})`);
		await shot(host, 'talk');
		await keepsSecret(wolf.page, word);

		await host.getByRole('button', { name: 'Go to the vote' }).click();
		const target = caught ? wolf : sheep[0];
		for (const [i, p] of pages.entries()) {
			const pick = names[i] === target.name ? names[(i + 1) % 4] : target.name;
			await p.locator('.tiles button').filter({ hasText: pick }).first().click();
			if (i === 1) await shot(p, 'vote');
			await p.getByRole('button', { name: `Vote for ${pick}` }).click();
			if (i === 2) {
				await expect(p.getByText('3 of 4 votes in')).toBeVisible();
				await expect(p.getByText('Waiting for Jo.')).toBeVisible();
				// Everyone's clues are still there to read.
				for (const name of names)
					for (const n of [1, 2]) await expect(p.getByText(`${name.toLowerCase()}ish${n}`)).toBeVisible();
				for (const n of [1, 2]) await expect(tv.getByText(`joish${n}`)).toBeVisible();
				await tvShot('vote');
				await shot(p, 'vote-in');
			}
		}
		if (caught) {
			await expect(wolf.page.getByText("You've been caught!")).toBeVisible();
			await expect(sheep[0].page.getByText(`The room caught ${wolf.name}`)).toBeVisible();
			// The sheep can talk, even about the word, and the wolf gets none of it.
			await sheep[0].page.getByLabel('Say something').fill(`I knew it. ${word} was easy!`);
			await sheep[0].page.getByLabel('Say something').press('Enter');
			await expect(sheep[1].page.getByText('I knew it.')).toBeVisible();
			await keepsSecret(wolf.page, word);
			expect(await tv.content()).not.toContain(word);
			await sheep[2].page.getByLabel('Say something').fill('half typed');
			await shot(wolf.page, 'guess-wolf');
			await shot(sheep[0].page, 'guess-watch');
			if (typo) {
				await wolf.page.getByLabel("What's the word?").fill(`${word}s`);
				await wolf.page.getByRole('button', { name: 'Lock in guess' }).click();
				await expect(wolf.page.getByText('The others decide if this counts.')).toBeVisible();
				const pause = host.getByRole('button', { name: 'Pause' });
				await pause.click();
				for (const s of sheep) await expect(s.page.getByText('Voting is paused. Talk it over!')).toBeVisible();
				await sheep[0].page.getByRole('button', { name: 'It counts' }).click();
				await expect(sheep[0].page.getByText('1 yes, 0 no')).toBeVisible();
				await shot(sheep[0].page, 'check-sheep');
				await shot(wolf.page, 'check-wolf');
				await shot(host, 'check-host');
				await host.getByRole('button', { name: 'Resume' }).click();
				for (const s of sheep) await s.page.getByRole('button', { name: 'It counts' }).click();
				for (const s of sheep) await expect(s.page.getByText(/The room said that counts, so they win 1 point/)).toBeVisible();
				await expect(wolf.page.getByText(/so you win 1 point/)).toBeVisible();
				await shot(host, 'result-typo');
				return;
			}
			await wolf.page.getByLabel("What's the word?").fill('Teapot');
			await wolf.page.getByRole('button', { name: 'Lock in guess' }).click();
			// Nothing like the word, but the room still has the say.
			for (const s of sheep) await s.page.getByRole('button', { name: "It doesn't" }).click();
			for (const p of pages) await expect(p.getByText('guessed "Teapot". The room said that doesn\'t count')).toBeVisible();
			await expect(sheep[1].page.getByText('2 (+2)')).toHaveCount(3);
			// The chat carries on, now with the wolf, and so does what was being typed.
			await expect(wolf.page.getByText('I knew it.')).toBeVisible();
			await expect(sheep[2].page.getByLabel('Say something')).toHaveValue('half typed');
			await wolf.page.getByLabel('Say something').fill('So close...');
			await wolf.page.getByRole('button', { name: 'Send' }).click();
			for (const p of pages) await expect(p.getByText('So close...')).toBeVisible();
		} else {
			for (const p of pages) await expect(p.getByText('The wolf got away')).toBeVisible();
			await expect(wolf.page.getByText('(+2)')).toBeVisible();
		}
		for (const p of pages) await expect(p.getByText(word, { exact: true })).toBeVisible();
		await shot(host, caught ? 'result-caught' : 'result-away');
	};
	await play(1, true);
	await host.getByRole('button', { name: 'Next word' }).click();
	await play(2, false);
	await host.getByRole('button', { name: 'Next word' }).click();
	await play(3, true, true);

	const [, marcus] = pages;
	await marcus.getByRole('button', { name: /Points: \d/ }).click();
	await expect(marcus.getByRole('heading', { name: 'Scoreboard' })).toBeVisible();
	await host.getByRole('button', { name: 'Menu' }).click();
	await host.getByRole('button', { name: 'End game' }).click();
	await host.getByRole('dialog').getByRole('button', { name: 'End game' }).click();
	await expect(marcus.getByText('Waiting for the host to start')).toBeVisible();
	expect(problems).toEqual([]);
});

test('the host can take out someone who has wandered off, and a missed turn says so', async ({ browser }) => {
	const names = ['Ava', 'Marcus', 'Priya', 'Jo', 'Lena'];
	const { pages, host, problems } = await table(browser, names);
	await settle(host, { rounds: 1, clueTime: 10, talkTime: 0 });
	await host.getByRole('button', { name: 'Start game' }).click();
	for (const p of pages) await expect(look(p)).toBeVisible();
	// Jo isn't there. Nobody but the host is offered a way out.
	for (const i of [0, 1, 2, 4]) await pages[i].getByRole('button', { name: "I'm ready" }).click();
	await expect(pages[1].getByText('Waiting for Jo')).toBeVisible();
	await expect(pages[1].getByRole('button', { name: 'Remove Jo' })).toHaveCount(0);
	await shot(host, 'away');
	await host.getByRole('button', { name: 'Remove Jo' }).click();
	await shot(host, 'away-ask');
	await host.getByRole('button', { name: 'Yes, remove' }).click();
	await expect(pages[3].getByText("You're out of the room")).toBeVisible();
	const left = pages.filter((_, i) => i !== 3);
	// If Jo was the wolf, there is a new word to look at first.
	await expect
		.poll(async () => {
			const view = await viewOf(host);
			if (view.phase === 'word')
				for (const p of left) {
					const ready = p.getByRole('button', { name: "I'm ready" });
					if (await ready.isVisible()) await ready.click();
				}
			return view.phase;
		})
		.toBe('clue');
	// Ava, who goes first, runs out of time.
	await expect(left[1].getByRole('heading', { name: 'Your turn' })).toBeVisible({ timeout: 15_000 });
	const missed = left[2].getByText('Missed turn', { exact: true });
	await expect(missed).toBeVisible();
	// What that means is only said when it is tapped.
	const why = left[2].getByText('"Missed turn" isn\'t a clue.', { exact: false });
	await expect(why).toHaveCount(0);
	await shot(left[2], 'missed');
	await missed.click();
	await expect(why).toBeVisible();
	if (SHOTS) await left[2].screenshot({ path: `${SHOTS}/missed-tip.png` });
	await left[2].getByRole('heading', { level: 1 }).click();
	await expect(why).toHaveCount(0);
	for (const [i, p] of left.slice(1).entries()) {
		await p.getByLabel('Your clue').fill(['hello', 'sunny', 'round'][i]);
		await p.getByRole('button', { name: 'Give clue' }).click();
	}
	await host.getByRole('button', { name: 'Go to the vote' }).click();
	// Tapping picks a player here, so only pointing at it explains.
	await expect(left[2].locator('.tiles').getByTitle(/isn't a clue/)).toBeVisible();
	await expect(why).toHaveCount(0);
	await shot(left[2], 'missed-vote');
	expect(problems).toEqual([]);
});

test('notes stay on the device, and a wolf leaving means a new word', async ({ browser }) => {
	const names = ['Ava', 'Marcus', 'Priya', 'Jo', 'Lena'];
	const { pages, host, problems } = await table(browser, names);
	const sent: string[] = [];
	host.on('request', (r) => sent.push(r.postData() ?? ''));
	await host.getByRole('button', { name: 'Start game' }).click();
	await expect(look(host)).toBeVisible();
	await host.getByRole('button', { name: 'Notes' }).click();
	const sheet = host.getByRole('dialog');
	await sheet.getByLabel('Notes').fill('zzprivate: Jo is odd');
	await shot(host, 'notes');
	await sheet.getByRole('button', { name: 'Done' }).click();
	await host.reload();
	await host.getByRole('button', { name: 'Notes' }).click();
	await expect(sheet.getByLabel('Notes')).toHaveValue('zzprivate: Jo is odd');
	await sheet.getByRole('button', { name: 'Done' }).click();
	expect(sent.join('')).not.toContain('zzprivate');

	// What other players do leaves your open card and notes alone.
	await look(host).click();
	await host.getByRole('button', { name: 'Notes' }).click();
	await pages[1].getByRole('button', { name: "I'm ready" }).click();
	await expect(host.getByText('1 of 5 ready')).toBeVisible();
	await expect(sheet).toBeVisible();
	await sheet.getByRole('button', { name: 'Done' }).click();
	await expect(host.getByRole('button', { name: /Tap to hide/ })).toBeVisible();

	const { wolves, word } = await roles(pages, names);
	const others = pages.filter((p) => p !== wolves[0].page);
	await wolves[0].page.getByRole('button', { name: 'Menu' }).click();
	await wolves[0].page.getByRole('button', { name: 'Leave game' }).click();
	await wolves[0].page.getByRole('button', { name: /^(Yes|Leave)/ }).last().click();
	for (const p of others) await expect(p.getByText('A wolf left, so everyone gets a new word')).toBeVisible();
	for (const p of others) expect(JSON.stringify(await viewOf(p))).not.toContain(`"${word}"`);
	// Not the first of them, who may be reading "You're the host now".
	const other = others.at(-1)!;
	await other.getByRole('button', { name: 'Notes' }).click();
	await expect(other.getByRole('dialog').getByLabel('Notes')).toHaveValue('');
	expect(problems).toEqual([]);
});

test('online: 20 players, 4 wolves, and time running out', async ({ browser }) => {
	test.setTimeout(150_000);
	const { pages, host, code, problems } = await table(browser, ['Player number 01', 'Marcus', 'Priya']);
	const { colours } = await (await host.request.get(`/api/rooms/${code}`)).json();
	const spare = Array.from({ length: 40 }, (_, i) => i).filter((i) => !colours.includes(i));
	const bots: APIRequestContext[] = [];
	for (let i = 4; i <= 20; i++) {
		const bot = await request.newContext({
			baseURL: i % 2 ? SECOND : 'http://localhost:4301',
			extraHTTPHeaders: { origin: i % 2 ? SECOND : 'http://localhost:4301' }
		});
		await bot.get('/wolf'); // gives it a device cookie
		const res = await bot.post(`/api/rooms/${code}/join`, { data: { name: `Bot ${i}`, colour: spare[i] } });
		expect(res.ok(), await res.text()).toBe(true);
		bots.push(bot);
	}
	const state = async (bot: APIRequestContext): Promise<RoomView> => {
		const reply = await bot.post(`/api/rooms/${code}/action`, { data: { type: 'awake' } });
		return (await reply.json()).view;
	};
	const send = (bot: APIRequestContext, phaseId: number, data: Record<string, unknown>) =>
		bot.post(`/api/rooms/${code}/action`, { data: { phaseId, ...data } });
	await settle(host, { wolves: 4, rounds: 1, sees: 'hint', clueTime: 10, voteTime: 10 });
	await expect(host.getByText('20 of 20 players')).toBeVisible();
	await host.getByRole('button', { name: 'Start game' }).click();
	await expect(look(host)).toBeVisible();
	const start = await state(bots[0]);
	const cards = [
		...(await Promise.all(pages.map(viewOf))),
		...(await Promise.all(bots.map(state)))
	].map((v) => v.wolf!.card!);
	const wolves = cards.filter((c) => c.role === 'wolf');
	expect(wolves).toHaveLength(4);
	expect(new Set(wolves.map((c) => (c.role === 'wolf' ? c.hint : ''))).size).toBe(4);
	await look(host).click();
	await shot(host, 'big-word');

	await Promise.all(bots.map((b) => send(b, start.phaseId, { type: 'ready' })));
	for (const p of pages) await p.getByRole('button', { name: "I'm ready" }).click();
	await expect(host.getByRole('heading', { name: 'Your turn' })).toBeVisible();
	await host.getByLabel('Your clue').fill('typed but not sent');
	// Time runs out for the host, and what they typed goes in.
	await expect(pages[1].getByText('typed but not sent')).toBeVisible({ timeout: 15_000 });
	for (const [i, p] of pages.slice(1).entries()) {
		await p.getByLabel('Your clue').fill('abcdefg'[i].repeat(40));
		await p.getByRole('button', { name: 'Give clue' }).click();
	}
	for (const [i, bot] of bots.entries()) {
		const { phaseId, phase } = await state(bot);
		expect(phase).toBe('clue');
		await send(bot, phaseId, { type: 'clue', text: `my idea${i}` });
	}
	await expect(host.getByText('Round 1 is done')).toBeVisible();
	await shot(host, 'big-clues');
	await host.getByRole('button', { name: 'Talk it over' }).click();
	await host.getByRole('button', { name: 'Go to the vote' }).click();
	await expect(host.getByText('Pick 4 wolves')).toBeVisible();
	await expect(host.getByRole('navigation').getByText(/4 wolves/)).toBeVisible();
	for (let i = 0; i < 3; i++) await host.locator('.tiles button').nth(i).click();
	await expect(host.getByRole('button', { name: 'Pick 1 more' })).toBeDisabled();
	await shot(host, 'big-vote');
	// Only the host picked anyone. Those three have one vote each, so all three are out.
	await expect(host.getByText(/The wolves got away|The room caught/)).toBeVisible({ timeout: 15_000 });
	const after = await viewOf(host);
	if (after.phase === 'result') expect(Object.values(after.wolf!.result!.votes)[0]).toHaveLength(3);
	else expect(after.wolf!.guessing!.caught.length).toBeGreaterThan(0);
	await shot(host, 'big-after');
	expect(problems).toEqual([]);
	await Promise.all(bots.map((b) => b.dispose()));
});

test('in person: the host runs the whole round from one phone', async ({ browser }) => {
	test.setTimeout(120_000);
	const names = ['Ava', 'Marcus', 'Priya', 'Jo'];
	const { pages, host, problems } = await table(browser, names);
	const [, marcus] = pages;
	await settle(host, { mode: 'live' });
	await expect(host.getByText('In person').first()).toBeVisible();
	await host.getByRole('button', { name: 'Start game' }).click();
	await expect(marcus.getByText('Clue round 1 of 2')).toBeVisible();
	await expect(marcus.getByRole('timer')).toHaveCount(0);
	await expect(marcus.getByText('Ava runs the game. You can take notes.')).toBeVisible();
	const { wolves, sheep, word } = await roles(pages, names);
	const wolf = wolves[0];
	await shot(host, 'live-host');
	await look(marcus).click();
	await shot(marcus, 'live-player');
	await host.getByRole('button', { name: 'Hide the word on every phone' }).click();
	for (const p of pages) await expect(p.getByText('Word hidden')).toBeVisible();
	for (const p of pages) await keepsSecret(p, word);
	await shot(marcus, 'live-hidden');
	await host.getByRole('button', { name: 'Show the word on every phone' }).click();
	await expect(look(marcus)).toBeVisible();

	await host.getByRole('button', { name: 'Start clue round 2' }).click();
	await expect(marcus.getByText('Clue round 2 of 2')).toBeVisible();
	await host.getByRole('button', { name: 'Start the voting round' }).click();
	const label = wolf.page === host ? 'Ava (You · Host)' : wolf.name;
	for (const p of pages) await expect(p.locator('.tiles').getByText(p === host ? 'Ava (You · Host)' : 'Ava (Host)')).toBeVisible();
	await expect(host.locator('.tiles').getByText('You', { exact: true })).toHaveCount(0);
	const tile = host.getByRole('button', { name: `Add a vote for ${label}.` });
	for (let i = 1; i <= 3; i++) {
		await tile.click();
		await expect(marcus.getByText(`${i} of 4 votes in`)).toBeVisible();
	}
	await expect(tile).toBeDisabled();
	await host.getByRole('button', { name: 'Undo last vote' }).click();
	await expect(marcus.getByText('2 of 4 votes in')).toBeVisible();
	await shot(host, 'live-count');
	await shot(marcus, 'live-count-player');
	await host.getByRole('button', { name: 'End voting' }).click();
	await expect(sheep[0].page.getByRole('heading', { name: `${wolf.page === sheep[0].page ? 'You' : wolf.name} was the wolf` })).toBeVisible();
	await keepsSecret(wolf.page, word);
	await host.getByRole('button', { name: /got it right/ }).click();
	await expect(host.getByRole('button', { name: /guessed the word/ })).toBeVisible();
	await shot(host, 'live-reveal');
	await host.getByRole('button', { name: 'Show the word' }).click();
	for (const p of pages) await expect(p.getByText(word, { exact: true })).toBeVisible();
	await expect(wolf.page.getByText('1 (+1)')).toHaveCount(4);
	await shot(host, 'live-result');
	await host.getByRole('button', { name: 'Next word' }).click();
	await expect(marcus.getByText('Clue round 1 of 2')).toBeVisible();
	await host.getByRole('button', { name: 'Menu' }).click();
	await host.getByRole('dialog').getByRole('button', { name: 'Skip this word' }).click();
	await expect(host.getByText('Nobody scores, and everyone gets a new word.')).toBeVisible();
	expect(problems).toEqual([]);
});

test('settings changed mid-round wait, and the next clue round starts by itself', async ({ browser }) => {
	const { pages, host, problems } = await table(browser, ['Ava', 'Marcus', 'Priya', 'Jo']);
	await host.getByRole('button', { name: 'Start game' }).click();
	for (const p of pages) await look(p).click();
	const settings = async () => {
		await host.getByRole('button', { name: 'Menu' }).click();
		await host.getByRole('button', { name: 'Settings' }).click();
	};
	await settings();
	await expect(host.getByText('A round is going on')).toBeVisible();
	await host.getByRole('button', { name: 'Points to win: less' }).click();
	await expect(host.getByText('Saved. Your changes start with the next round.')).toBeVisible();
	await host.getByRole('radio', { name: 'In person' }).or(host.getByRole('button', { name: 'In person' })).first().click();
	await expect(host.getByText("You'll switch to in person")).toBeVisible();
	await shot(host, 'settings-queued');
	await host.getByRole('button', { name: 'Done' }).click();
	await expect(host.getByText('Points: 0 of 8')).toBeVisible();

	for (const p of pages) await p.getByRole('button', { name: "I'm ready" }).click();
	for (let turn = 0; turn < 4; turn++) {
		const mine = (p: Page) => p.getByRole('heading', { name: 'Your turn' });
		await expect.poll(async () => (await Promise.all(pages.map((p) => mine(p).isVisible()))).filter(Boolean).length).toBe(1);
		for (const p of pages)
			if (await mine(p).isVisible()) {
				await p.getByLabel('Your clue').fill(`${'vwxy'[turn]}q`);
				await p.getByRole('button', { name: 'Give clue' }).click();
				await expect(mine(p)).toHaveCount(0);
				break;
			}
	}
	await expect(pages[1].getByText('Round 1 is done')).toBeVisible();
	await expect(pages[1].getByText('It starts by itself')).toBeVisible();
	await shot(pages[1], 'clue-auto');
	// Nobody taps anything. The host is brought back from settings when it is their turn.
	await settings();
	await expect(host.getByRole('heading', { name: 'Game settings' })).toBeVisible();
	await expect(pages[1].getByText('Clue round 2 of 2')).toBeVisible({ timeout: 15_000 });
	await expect(pages[1].getByRole('heading', { name: "Ava's turn" })).toBeVisible();
	await expect(host.getByRole('heading', { name: 'Your turn' })).toBeVisible();

	// A new word starts a new round, so the saved settings start too. How you play still waits.
	await host.getByRole('button', { name: 'Menu' }).click();
	await host.getByRole('button', { name: 'Skip this word' }).click();
	await host.getByRole('button', { name: /skip/i }).last().click();
	await expect(host.getByText('Points: 0 of 6')).toBeVisible();
	for (const p of pages) {
		await expect(p.getByRole('heading', { name: 'New settings' })).toBeVisible();
		await expect(p.getByText('Points to win: 6', { exact: true })).toBeVisible();
		await expect(p.getByText('New settings ·')).toHaveCount(0);
	}
	await shot(pages[1], 'settings-news');
	expect(problems).toEqual([]);
});

test('the first to enough points wins, and a tie is shared', async ({ browser }) => {
	test.setTimeout(120_000);
	const names = ['Ava', 'Marcus', 'Priya', 'Jo'];
	const { pages, host, code, problems } = await table(browser, names);
	const tv = await device(browser);
	await tv.goto(`/tv/${code}`);
	await expect(host.getByText('first to 8 points')).toBeVisible();
	await host.getByRole('button', { name: /Game settings/ }).click();
	const less = host.getByRole('button', { name: 'Points to win: less' });
	await less.scrollIntoViewIfNeeded();
	await less.click();
	await less.click();
	await shot(host, 'goal-setting');
	await host.getByRole('button', { name: 'Done' }).click();
	await expect(host.getByText('first to 4 points')).toBeVisible();
	await settle(host, { mode: 'live', rounds: 1 });
	await host.getByRole('button', { name: 'Start game' }).click();
	const won: Record<string, number> = {};
	for (const round of [1, 2]) {
		await expect(host.getByText(`Round ${round} · 1 wolf · Points: ${won.Ava ?? 0} of 4`)).toBeVisible();
		const { wolves, sheep } = await roles(pages, names);
		for (const s of sheep) won[s.name] = (won[s.name] ?? 0) + 2;
		await host.getByRole('button', { name: 'Start the voting round' }).click();
		const label = wolves[0].page === host ? 'Ava (You · Host)' : wolves[0].name;
		await host.getByRole('button', { name: `Add a vote for ${label}.` }).click();
		await host.getByRole('button', { name: 'End voting' }).click();
		await host.getByRole('button', { name: 'Show the word' }).click();
		if (round === 1) await host.getByRole('button', { name: 'Next word' }).click();
	}
	await expect(pages[1].getByText('shows who won next')).toBeVisible();
	await host.getByRole('button', { name: 'See who won' }).click();
	const winners = names.filter((n) => won[n] === 4);
	expect(winners.length).toBeGreaterThan(1);
	for (const [i, p] of pages.entries()) {
		await expect(p.getByText('Game over after 2 rounds')).toBeVisible();
		for (const name of winners) await expect(p.getByRole('heading', { level: 1 })).toContainText(name === names[i] ? 'You' : name);
		await expect(p.locator('li.won')).toHaveCount(winners.length);
	}
	await expect(tv.getByText('Game over after 2 rounds')).toBeVisible();
	await shot(host, 'wolf-over');
	await shot(pages[1], 'wolf-over-player');
	if (SHOTS) {
		await tv.setViewportSize({ width: 1280, height: 720 });
		await tv.screenshot({ path: `${SHOTS}/wolf-over-tv.png` });
	}
	await host.getByRole('button', { name: 'Play again' }).click();
	await expect(host.getByText('first to 4 points')).toBeVisible();
	await expect(pages[1].getByText("You're in")).toBeVisible();
	expect(problems).toEqual([]);
});

test('everyone sees what help the wolf gets, and the wolf hears if they type the word', async ({ browser }) => {
	const names = ['Ava', 'Marcus', 'Priya', 'Jo'];
	const { pages, host, problems } = await table(browser, names);
	await expect(pages[1].getByText('Wolf help: category')).toBeVisible();
	await host.getByRole('button', { name: /Game settings/ }).click();
	const both = host.getByRole('button', { name: 'Category + hint' });
	await both.click();
	await expect(both).toHaveAttribute('aria-pressed', 'true');
	await both.scrollIntoViewIfNeeded();
	await shot(host, 'help-setting');
	await host.getByRole('button', { name: 'Done' }).click();
	await expect(pages[1].getByText('Wolf help: category + hint', { exact: true })).toBeVisible();
	await expect(pages[1].getByText('New settings · Wolf help: category + hint')).toBeVisible();
	await expect(host.getByText('New settings')).toHaveCount(0);
	await shot(pages[1], 'help-lobby');
	await settle(host, { rounds: 1, talkTime: 0, breakTime: 5, redemption: false });
	await host.getByRole('button', { name: 'Start game' }).click();
	for (const p of pages) await expect(p.getByText('Wolf help: category + hint', { exact: true })).toBeVisible();
	const { wolves, word } = await roles(pages, names);
	const wolf = wolves[0];
	const card = wolf.card as { category: string; hint: string };
	await look(wolf.page).click();
	await expect(wolf.page.getByText(`Category: ${card.category}`)).toBeVisible();
	await expect(wolf.page.getByText(`you could say "${card.hint}"`)).toBeVisible();
	await shot(wolf.page, 'help-card');
	for (const p of pages) await p.getByRole('button', { name: "I'm ready" }).click();
	for (const [i, p] of pages.entries()) {
		await expect(p.getByText(/Clue round 1 of 1 · Wolf help/)).toBeVisible();
		const box = p.getByLabel('Your clue');
		const give = p.getByRole('button', { name: 'Give clue' });
		if (p === wolf.page) {
			await box.fill(word.toLowerCase());
			await give.click();
			await expect(p.getByText("That's the secret word!")).toBeVisible();
			await expect(give).toBeDisabled();
			await shot(p, 'help-exact');
			for (const other of pages) if (other !== p) await expect(other.getByText("That's the secret word!")).toHaveCount(0);
		}
		await box.fill(['hello', 'sunny', 'round', 'heavy'][i]);
		await give.click();
	}
	// Nobody taps anything: the vote starts by itself too.
	await expect(pages[1].getByText('The vote starts by itself')).toBeVisible();
	await shot(pages[1], 'help-last');
	await expect(pages[1].locator('.tiles').getByText('Ava (Host)')).toBeVisible({ timeout: 10_000 });
	await shot(pages[1], 'help-vote');
	for (const [i, p] of pages.entries()) {
		const pick = p === wolf.page ? names[(i + 1) % 4] : wolf.name;
		await p.locator('.tiles button').filter({ hasText: pick }).first().click();
		await p.getByRole('button', { name: `Vote for ${pick}` }).click();
	}
	for (const p of pages) {
		await expect(p.getByText(`Category: ${card.category}`)).toBeVisible();
		await expect(p.getByText(`Hint: you could say "${card.hint}"`)).toBeVisible();
	}
	await pages[1].getByRole('button', { name: 'Not a good hint?' }).click();
	await expect(pages[1].getByRole('button', { name: "Thanks, we'll look at this hint" })).toHaveAttribute('aria-pressed', 'true');
	await expect(pages[1].getByRole('button', { name: 'Not a good category?' })).toBeVisible();
	await expect(pages[1].getByRole('button', { name: 'Not a good word?' })).toBeVisible();
	// What the host changes now is listed for everyone, and stays up.
	await host.getByRole('button', { name: 'Menu' }).click();
	await host.getByRole('button', { name: 'Settings' }).click();
	await host.getByRole('button', { name: 'Points to win: less' }).click();
	await host.getByRole('button', { name: 'Clue rounds: more', exact: true }).click();
	await host.getByRole('button', { name: 'Done' }).click();
	for (const p of pages) {
		await expect(p.getByRole('heading', { name: 'New settings from the next word' })).toBeVisible();
		await expect(p.getByText('Clue rounds: 2', { exact: true })).toBeVisible();
		await expect(p.getByText('New settings ·')).toHaveCount(0);
	}
	await shot(pages[1], 'help-result');
	// Still there after loading the page again.
	await pages[1].reload();
	await expect(pages[1].getByRole('button', { name: "Thanks, we'll look at this hint" })).toBeVisible();
	expect(problems).toEqual([]);
});

test('with wolf redemption off, the round ends at the vote', async ({ browser }) => {
	const names = ['Ava', 'Marcus', 'Priya'];
	const { pages, host, problems } = await table(browser, names);
	await expect(host.getByText('redemption on')).toBeVisible();
	await host.getByRole('button', { name: /Game settings/ }).click();
	const box = host.getByLabel(/Wolf redemption/);
	await expect(box).toBeChecked();
	await box.scrollIntoViewIfNeeded();
	await shot(host, 'setting');
	await box.uncheck();
	await host.getByRole('button', { name: 'Done' }).click();
	await expect(host.getByText('redemption off')).toBeVisible();
	await settle(host, { rounds: 1, talkTime: 0 });
	await host.getByRole('button', { name: 'Start game' }).click();
	await expect(look(host)).toBeVisible();
	const { wolves, sheep } = await roles(pages, names);
	const wolf = wolves[0];
	for (const p of pages) await p.getByRole('button', { name: "I'm ready" }).click();
	for (const [i, p] of pages.entries()) {
		await p.getByLabel('Your clue').fill(['hello', 'sunny', 'round'][i]);
		await p.getByRole('button', { name: 'Give clue' }).click();
	}
	await host.getByRole('button', { name: 'Go to the vote' }).click();
	for (const [i, p] of pages.entries()) {
		const pick = p === wolf.page ? names[(i + 1) % 3] : wolf.name;
		await p.locator('.tiles button').filter({ hasText: pick }).first().click();
		await p.getByRole('button', { name: `Vote for ${pick}` }).click();
	}
	for (const p of pages) await expect(p.getByText('The room caught the wolf!')).toBeVisible();
	await expect(host.getByText('1 (+1)')).toHaveCount(2);
	await expect(sheep[0].page.getByText(/guess/)).toHaveCount(0);
	await shot(host, 'result-off');
	expect(problems).toEqual([]);
});
