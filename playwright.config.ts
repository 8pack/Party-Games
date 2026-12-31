import { defineConfig } from '@playwright/test';

// Two copies of the server share one database, as they can on Vercel.
const server = (port: number) => ({
	command: `npx vite preview --port ${port} --strictPort --bypass-lock`,
	port,
	env: { TURSO_DATABASE_URL: 'file:e2e.db' },
	reuseExistingServer: true
});

export default defineConfig({
	testDir: 'tests',
	fullyParallel: true,
	workers: 4,
	timeout: 60_000,
	reporter: 'list',
	use: {
		baseURL: 'http://localhost:4301',
		channel: process.platform === 'win32' ? 'msedge' : undefined,
		viewport: { width: 390, height: 844 },
		trace: 'off'
	},
	webServer: [server(4301), server(4302)]
});
