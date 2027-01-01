<script lang="ts">
	import { encode } from 'uqr';
	import { page } from '$app/state';

	/** Scanning this opens the join page with the code filled in. */
	let { code }: { code: string } = $props();
	const qr = $derived(encode(`${page.url.origin}/join/${code}`, { border: 3 }));
	const path = $derived(
		qr.data.flatMap((row, y) => row.flatMap((on, x) => (on ? [`M${x} ${y}h1v1h-1z`] : []))).join('')
	);
</script>

<!-- Always dark on white: many cameras can't read it the other way round. -->
<svg viewBox="0 0 {qr.size} {qr.size}" role="img" aria-label="QR code to join room {code}" shape-rendering="crispEdges">
	<rect width="100%" height="100%" fill="#ffffff" />
	<path d={path} fill="#232a22" />
</svg>

<style>
	svg {
		display: block;
		width: 100%;
		height: auto;
		border-radius: 8%;
	}
</style>
