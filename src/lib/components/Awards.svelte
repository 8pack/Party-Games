<script lang="ts">
	import { copyText } from '#lib/client/copy.ts';
	import type { RoomLink } from '#lib/client/room.svelte.ts';
	import { playedLines } from '#lib/game/awards.ts';
	import type { RoomView } from '#lib/game/types.ts';
	import { hostName } from './sheeple/props.ts';

	let {
		view,
		link,
		isHost,
		say
	}: { view: RoomView; link: RoomLink; isHost: boolean; say: (text: string) => void } = $props();
	const awards = $derived(view.awards!);
	const played = $derived(playedLines(view.played));
	const all = (names: string[]) =>
		names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

	async function share() {
		const text = [
			'Our Party Games awards 🏆',
			...played,
			...awards.map((a) => `${a.title}: ${all(a.names)} (${a.why[0].toLowerCase()}${a.why.slice(1)})`),
			location.origin
		].join('\n');
		try {
			if (navigator.share) return await navigator.share({ text });
		} catch (error) {
			if ((error as Error).name === 'AbortError') return; // they changed their mind
		}
		say((await copyText(text)) ? 'Copied. Paste it into your group chat.' : "This browser can't share. Take a screenshot instead.");
	}
	async function done() {
		const reply = await link.act('done');
		if (!reply.ok) say(reply.error);
	}
</script>

<main class="page">
	<div class="top">
		<p class="soft">Room {view.code}</p>
		<h1 class="big">End-of-night awards</h1>
		{#each played as line (line)}<p class="played">{line}</p>{/each}
	</div>
	<ul>
		{#each awards as a, i (a.title)}
			<li style:--i={i}>
				<span>{a.title}</span>
				<strong>{all(a.names)}</strong>
				<small>{a.why}</small>
			</li>
		{/each}
	</ul>
	<div class="push end">
		<button type="button" class="btn" onclick={share}>Share the awards</button>
		{#if isHost}
			<button type="button" class="btn plain small" onclick={done}>Done</button>
		{:else}
			<p class="soft" role="status">{hostName(view)} can go back to the game.</p>
		{/if}
	</div>
</main>

<style>
	.top,
	.end {
		text-align: center;
	}
	.played {
		margin-top: 4px;
		font-weight: 800;
	}
	.end {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	li {
		padding: 12px 18px;
		border-radius: 20px;
		background: #ffc93c;
		color: #232a22;
		text-align: center;
		overflow-wrap: anywhere;
	}
	span,
	small {
		display: block;
		font-size: 14px;
		font-weight: 800;
	}
	small {
		font-weight: 700;
	}
	strong {
		display: block;
		font: 700 26px/1.2 var(--title);
	}
	@media (prefers-reduced-motion: no-preference) {
		li {
			animation: arrive 0.45s calc(var(--i) * 0.35s) ease-out backwards;
		}
	}
	@keyframes arrive {
		from {
			opacity: 0;
			transform: translateY(24px) scale(0.92);
		}
	}
</style>
