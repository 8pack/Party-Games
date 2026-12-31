<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { updated } from '$app/state';
	import { call } from '#lib/client/api.ts';
	import { needsInstallTip, sawInstallTip } from '#lib/client/device.ts';
	import CodeInput from '#lib/components/CodeInput.svelte';
	import Logo from '#lib/components/Logo.svelte';
	import { GAMES, MAX_PLAYERS, type GameId } from '#lib/game/settings.ts';

	let { data } = $props();
	let code = $state('');
	let error = $state('');
	let busy = $state(false);
	let tip = $state(false);
	onMount(() => {
		tip = needsInstallTip();
		void updated.check().catch(() => {});
	});

	async function join(event: SubmitEvent) {
		event.preventDefault();
		if (code.length !== 4 || busy) return;
		busy = true;
		const reply = await call<{ seated: boolean }>(`/api/rooms/${code}`);
		busy = false;
		if (!reply.ok) error = reply.error;
		else await goto(`/join/${code}`);
	}
</script>

<svelte:head><title>Party Games</title></svelte:head>

<div class="theme home">
	<main class="page">
		<h1 class="big">Party Games</h1>
		{#if updated.current}
			<div class="card news" role="status">
				A new version is ready.
				<button type="button" class="btn small" onclick={() => location.reload()}>Update</button>
			</div>
		{/if}
		{#if data.room}
			<a class="btn" href="/room/{data.room.code}">Back to room {data.room.code}</a>
		{/if}
		<nav aria-label="Pick a game">
			{#each Object.entries(GAMES) as [id, game] (id)}
				<a class="game {id}" href="/{id}">
					<Logo game={id as GameId} width={96} />
					<span>
						<strong>{game.name}</strong>
						{game.about}
						<small>{game.least} to {MAX_PLAYERS} players</small>
					</span>
				</a>
			{/each}
		</nav>
		<form onsubmit={join}>
			<CodeInput bind:code label="Have a code?" {error} oninput={() => (error = '')} />
			<button class="btn plain" disabled={code.length !== 4 || busy}>Join</button>
		</form>
		{#if tip}
			<div class="card news">
				<span>To keep this on your phone like an app, tap Share, then "Add to Home Screen".</span>
				<button
					type="button"
					class="btn plain small"
					onclick={() => {
						tip = false;
						sawInstallTip();
					}}>Got it</button
				>
			</div>
		{/if}
	</main>
</div>

<style>
	nav,
	form {
		display: flex;
		flex-direction: column;
		gap: 14px;
	}
	form {
		margin-top: 12px;
	}
	.news {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 14px;
		font-size: 15px;
		font-weight: 800;
	}
	.news .btn {
		width: auto;
		flex-shrink: 0;
	}
	.game {
		min-height: 148px;
		padding: 20px;
		border-radius: 24px;
		display: flex;
		align-items: center;
		gap: 18px;
		text-decoration: none;
		background: var(--bg);
		color: var(--ink);
		border: 2px solid #232a22;
	}
	.game strong {
		display: block;
		margin-bottom: 4px;
		font: 700 26px/1.1 var(--title);
	}
	.game small {
		display: block;
		margin-top: 6px;
		font-size: 15px;
		font-weight: 800;
	}
	.game:focus-visible {
		outline-color: #232a22;
	}
</style>
