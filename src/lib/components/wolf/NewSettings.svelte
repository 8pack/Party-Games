<script lang="ts">
	// Stays up for as long as the screen it is on.
	let { title = 'New settings', list }: { title?: string; list: string[] } = $props();
</script>

{#if list.length}
	<div class="card news">
		<h2>{title}</h2>
		<ul>
			{#each list as line (line)}<li>{line}</li>{/each}
		</ul>
	</div>
{/if}

<style>
	.news {
		border: 2px solid var(--main);
	}
	h2 {
		font-size: 18px;
	}
	ul {
		margin: 4px 0 0;
		padding: 0;
		list-style: none;
	}
	li {
		overflow-wrap: anywhere;
		font-size: 15px;
		font-weight: 800;
	}
</style>
