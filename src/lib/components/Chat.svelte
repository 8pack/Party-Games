<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import type { ChatLine } from '#lib/game/types.ts';
	import ChatForm from './ChatForm.svelte';
	import ChatLog from './ChatLog.svelte';

	/** The chat after a vote or a game. Nothing in person, or while you can't chat. */
	let { view, chat, act, who, draft, note = '' }: Omit<ComponentProps<typeof ChatLog>, 'chat' | 'boxed'> & ComponentProps<typeof ChatForm> & { chat: ChatLine[] | null; note?: string } = $props();
</script>

{#if chat}
	<div class="card">
		<h2>Chat</h2>
		{#if note}<p class="soft">{note}</p>{/if}
		<ChatLog {view} {chat} {who} boxed />
		<ChatForm {act} {draft} />
	</div>
{/if}

<style>
	.card {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	h2 {
		font-size: 20px;
	}
	p {
		font-size: 14px;
	}
</style>
