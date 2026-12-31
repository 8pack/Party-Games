<script lang="ts">
	import NoRoom from '#lib/components/NoRoom.svelte';
	import Tv from '#lib/components/Tv.svelte';
	let { data } = $props();
</script>

{#if data.view}
	{#key data.code}<Tv code={data.code} first={data.view} host={data.host} />{/key}
{:else}
	<NoRoom />
{/if}
