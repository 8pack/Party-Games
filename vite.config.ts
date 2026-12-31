import adapter from '@sveltejs/adapter-vercel';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	plugins: [
		sveltekit({
			// One setting for every route, so they all share one Vercel function. That way an action
			// usually lands on the same server copy as the live streams and can wake them at once.
			// 300 seconds is the free plan's limit; streams end themselves before it.
			// The adapter makes symbolic links, which Windows blocks without developer mode. Vercel builds
			// the site itself, so a Windows computer only needs the plain build.
			adapter:
				process.platform === 'win32' ? undefined : adapter({ regions: ['iad1'], maxDuration: 300 })
		})
	],
	// Lets phones on the same Wi-Fi open the copy running on your computer.
	server: { host: true },
	test: {
		include: ['src/**/*.test.ts'],
		environment: 'node',
		env: { TURSO_DATABASE_URL: 'file:unit-test.db' }
	}
});
