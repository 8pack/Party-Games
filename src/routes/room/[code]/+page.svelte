<script lang="ts">
	import RoomScreen from '#lib/components/RoomScreen.svelte';
	let { data } = $props();
</script>

{#key data.code + (data.view?.you ?? '')}<RoomScreen {data} />{/key}
