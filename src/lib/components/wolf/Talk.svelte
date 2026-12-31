<script lang="ts">
	import { tick } from 'svelte';
	import { CHAT_MAX, COLOURS } from '#lib/game/names.ts';
	import ClueList from './ClueList.svelte';
	import Head from './Head.svelte';
	import type { WolfProps } from './props.ts';

	let { view, game, link, isHost, act, who, onside }: WolfProps = $props();
	const chat = $derived(game.chat ?? []);
	const colourOf = (id: string) => COLOURS[view.players.find((p) => p.id === id)?.colour ?? -1]?.hex;
	let text = $state('');
	let busy = $state(false);
	let log: HTMLDivElement;

	async function send() {
		const saying = text.trim();
		if (busy || !saying) return;
		busy = true;
		text = '';
		if (!(await act('say', { text: saying }))) text = saying;
		busy = false;
	}
	// Follow the chat, unless someone has scrolled up to read.
	$effect.pre(() => {
		void chat.at(-1)?.id;
		if (!log) return;
		const page = document.documentElement;
		const near =
			log.scrollHeight - log.scrollTop - log.clientHeight < 80 &&
			page.scrollHeight - window.scrollY - window.innerHeight < 160;
		if (!near) return;
		void tick().then(() => {
			log.scrollTop = log.scrollHeight;
			window.scrollTo(0, page.scrollHeight);
		});
	});
</script>

<div class="a">
	<Head {view} {link} {onside} title="Talk it over" text="Whose clues sounded like guesses?" />
	<details class="card phone">
		<summary>See all the clues</summary>
		<ClueList {game} {who} />
	</details>
	<div class="log" role="log" aria-label="Chat" bind:this={log}>
		{#each chat as m (m.id)}
			<div
				class={{ mine: m.player === view.you, coloured: colourOf(m.player) }}
				style:background={colourOf(m.player)}
			>
				<span>{who(m.player)}</span>{m.text}
			</div>
		{:else}
			<p class="soft">Nobody has said anything yet.</p>
		{/each}
	</div>
</div>
<div class="b">
	<div class="dock">
		<form
			onsubmit={(e) => {
				e.preventDefault();
				void send();
			}}
		>
			<label for="say">Say something</label>
			<div>
				<input
					id="say"
					type="text"
					bind:value={text}
					maxlength={CHAT_MAX}
					autocomplete="off"
					enterkeyhint="send"
				/>
				<button class="btn plain small" disabled={!text.trim()}>Send</button>
			</div>
		</form>
		{#if isHost}
			<button type="button" class="btn" onclick={() => act('toVote')}>Go to the vote</button>
		{/if}
	</div>
	<div class="card desk">
		<h2>Clues</h2>
		<ClueList {game} {who} />
	</div>
</div>

<style>
	summary {
		min-height: 24px;
		cursor: pointer;
		font-size: 15px;
		font-weight: 800;
	}
	details[open] summary {
		margin-bottom: 10px;
	}
	.log {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.log > div {
		align-self: flex-start;
		max-width: 80%;
		padding: 10px 14px;
		border-radius: 16px;
		background: var(--card);
		font-size: 15px;
		line-height: 1.4;
		overflow-wrap: anywhere;
	}
	.log > div.mine {
		align-self: flex-end;
	}
	.log > div.coloured {
		color: #232a22;
	}
	.log span {
		display: block;
		font-size: 13px;
		font-weight: 800;
	}
	.log p,
	label {
		font-size: 15px;
		font-weight: 800;
	}
	form div {
		margin-top: 6px;
		display: flex;
		gap: 8px;
	}
	form input {
		flex: 1;
		min-width: 0;
	}
	form .btn {
		min-height: 54px;
	}
	.desk {
		display: none;
	}
	h2 {
		margin-bottom: 6px;
		font-size: 20px;
	}
	@media (min-width: 760px) {
		.phone {
			display: none;
		}
		.desk {
			display: block;
		}
		.log {
			max-height: 60vh;
			overflow-y: auto;
		}
	}
</style>
