<script lang="ts">
	import ChatForm from '../ChatForm.svelte';
	import ChatLog from '../ChatLog.svelte';
	import ClueList from './ClueList.svelte';
	import Head from './Head.svelte';
	import type { WolfProps } from './props.ts';

	let { view, game, link, isHost, act, who, onside, draft }: WolfProps = $props();
</script>

<div class="a">
	<Head {view} {link} {onside} title="Talk it over" text="Whose clues sounded like guesses?" />
	<details class="card phone">
		<summary>See all the clues</summary>
		<ClueList {view} {game} {who} />
	</details>
	<ChatLog {view} chat={game.chat ?? []} {who} />
</div>
<div class="b">
	<div class="dock">
		<ChatForm {act} {draft} />
		{#if isHost}
			<button type="button" class="btn" onclick={() => act('toVote')}>Go to the vote</button>
		{/if}
	</div>
	<div class="card desk">
		<h2>Clues</h2>
		<ClueList {view} {game} {who} />
	</div>
</div>

<style>
	summary {
		min-height: 24px;
		cursor: pointer;
		font-size: 15px;
		font-weight: 800;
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
	}
</style>
