<script lang="ts">
	import ChatForm from './ChatForm.svelte';
	import ChatLog from './ChatLog.svelte';
	import type { WolfProps } from './props.ts';

	/** The chat after the vote. Nothing in person, or while you can't chat. */
	let { view, game, act, who, draft, note = '' }: Pick<WolfProps, 'view' | 'game' | 'act' | 'who' | 'draft'> & { note?: string } = $props();
</script>

{#if game.chat}
	<div class="card">
		<h2>Chat</h2>
		{#if note}<p class="soft">{note}</p>{/if}
		<ChatLog {view} {game} {who} boxed />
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
