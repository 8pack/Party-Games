import { defineEnvVars } from '@sveltejs/kit/env';

const optional = (value: string | undefined) => value ?? '';

export const variables = defineEnvVars({
	TURSO_DATABASE_URL: { schema: optional, description: 'Turso address. Unset means local.db.' },
	TURSO_AUTH_TOKEN: { schema: optional, description: 'Turso token. Not needed for a local file.' },
	VERCEL: { schema: optional, description: 'Set by Vercel on its own servers.' }
});
