export type Reply<T> = { ok: true; data: T } | { ok: false; status: number; error: string };

/** Never throws: a failed request comes back as an error to show. */
export async function call<T>(path: string, body?: unknown): Promise<Reply<T>> {
	try {
		const response = await fetch(path, {
			method: body === undefined ? 'GET' : 'POST',
			headers: body === undefined ? {} : { 'content-type': 'application/json' },
			body: body === undefined ? undefined : JSON.stringify(body)
		});
		const data = await response.json().catch(() => null);
		if (response.ok) return { ok: true, data };
		return {
			ok: false,
			status: response.status,
			error: data?.error ?? 'Something went wrong. Try again.'
		};
	} catch {
		return { ok: false, status: 0, error: "Couldn't connect. Check your internet and try again." };
	}
}
