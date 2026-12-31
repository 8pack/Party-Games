<script lang="ts">
	import { page } from '$app/state';
</script>

<svelte:head><title>Party Games</title></svelte:head>
<div class="theme home">
	<main class="page">
		<h1 class="big">{page.status === 404 ? 'Nothing here' : 'Something went wrong'}</h1>
		<p class="soft">
			{#if page.status === 404}
				That page doesn't exist.
			{:else if page.status === 503}
				{page.error?.message}
			{:else}
				Wait a moment, then try again.
			{/if}
		</p>
		<a class="btn" href="/">Back to the start</a>
	</main>
</div>
