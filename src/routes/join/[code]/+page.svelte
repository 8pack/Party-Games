<script lang="ts">
	import JoinForm from '#lib/components/JoinForm.svelte';
	import NoRoom from '#lib/components/NoRoom.svelte';
	import { GAMES } from '#lib/game/settings.ts';
	let { data } = $props();
</script>

<svelte:head><title>{data.game ? `Join ${GAMES[data.game].name}` : 'Party Games'}</title></svelte:head>

{#if data.game}
	<div class="theme {data.game}">
		{#key data.code}<JoinForm game={data.game} kind="join" fixedCode={data.code} colours={data.colours} />{/key}
	</div>
{:else}
	<NoRoom />
{/if}
