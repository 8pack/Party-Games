<script lang="ts">
	import { page } from '$app/state';
</script>

<svelte:head><title>Party Games</title></svelte:head>
<div class="theme home">
	<main class="page">
		<h1 class="big">{page.status === 404 ? 'Nothing here' : 'Something went wrong'}</h1>
		<p class="soft">
			{page.status === 404 ? "That page doesn't exist." : 'Wait a moment, then try again.'}
		</p>
		<a class="btn" href="/">Back to the start</a>
	</main>
</div>
