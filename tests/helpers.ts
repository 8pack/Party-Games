import { createClient } from '@libsql/client';
import type { Browser, Page } from '@playwright/test';

export const SECOND = 'http://localhost:4302';

/** A new device: its own cookies and storage. */
export async function device(browser: Browser, base = 'http://localhost:4301'): Promise<Page> {
	const context = await browser.newContext({ baseURL: base });
	return context.newPage();
}

export async function create(page: Page, name: string, game = 'sheeple'): Promise<string> {
	await page.goto(`/${game}`);
	await page.getByRole('button', { name: 'Create a room' }).click();
	await page.getByLabel('Your name').fill(name);
	await page.getByRole('button', { name: 'Create room' }).click();
	await page.waitForURL(/\/room\/[A-Z]{4}$/);
	return page.url().slice(-4);
}

export async function join(page: Page, code: string, name: string) {
	await page.goto(`/join/${code}`);
	await page.getByLabel('Your name').fill(name);
	await page.getByRole('button', { name: 'Join room' }).click();
}

/** Pretends the phone was locked (or unlocked), as the page would see it. */
export const setHidden = (page: Page, hidden: boolean) =>
	page.evaluate((h) => {
		Object.defineProperty(document, 'hidden', { value: h, configurable: true });
		document.dispatchEvent(new Event('visibilitychange'));
	}, hidden);

export async function sql(statement: string, args: (string | number)[] = []) {
	const db = createClient({ url: 'file:e2e.db', timeout: 5000 });
	await db.execute({ sql: statement, args });
	db.close();
}
