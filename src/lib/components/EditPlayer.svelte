<script lang="ts">
	import { untrack } from 'svelte';
	import { rememberPlayer } from '#lib/client/device.ts';
	import type { RoomLink } from '#lib/client/room.svelte.ts';
	import { cleanName } from '#lib/game/names.ts';
	import type { RoomView } from '#lib/game/types.ts';
	import PlayerFields from './PlayerFields.svelte';

	let { view, link, ondone }: { view: RoomView; link: RoomLink; ondone: () => void } = $props();
	const me = untrack(() => view.players.find((p) => p.id === view.you));
	let name = $state(me?.name ?? '');
	let colour = $state(me?.colour ?? 0);
	const used = $derived(view.players.filter((p) => p.id !== view.you).map((p) => p.colour));
	// Someone else may take the colour picked here before it is saved.
	$effect(() => {
		if (colour !== me?.colour && used.includes(colour)) colour = me?.colour ?? 0;
	});
	let error = $state('');
	let busy = $state(false);

	async function save(event: SubmitEvent) {
		event.preventDefault();
		if (busy || !cleanName(name)) return;
		busy = true;
		const reply = await link.act('edit', { name, colour });
		busy = false;
		if (!reply.ok) return void (error = reply.error);
		rememberPlayer(cleanName(name)!, colour);
		ondone();
	}
</script>

<main class="page">
	<button class="back" onclick={ondone}>Back</button>
	<h1 class="big">Change my name</h1>
	<form onsubmit={save}>
		<PlayerFields bind:name bind:colour {used} {error} />
		<button class="btn push" disabled={busy || !cleanName(name)}>Save</button>
	</form>
</main>

<style>
	form {
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	@media (min-width: 760px) {
		form {
			flex: none;
		}
	}
</style>
