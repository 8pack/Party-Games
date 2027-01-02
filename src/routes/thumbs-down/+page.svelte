<script lang="ts">
	let { data } = $props();
	const parts = $derived(
		[
			{ name: 'Sheeple questions', list: data.list.filter((d) => d.game === 'sheeple') },
			{ name: 'Wolf in the Wool words', list: data.list.filter((d) => d.game === 'wolf' && !d.hint) },
			{ name: 'Wolf in the Wool hints and categories', list: data.list.filter((d) => d.hint) }
		].filter((p) => p.list.length)
	);
</script>

<svelte:head>
	<title>Thumbs down · Party Games</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="theme sheeple">
	<main class="page">
		<h1>Thumbs down</h1>
		<p class="soft">What players didn't like, most disliked first. Anything that has been replaced drops off this list.</p>
		{#each parts as { name, list } (name)}
			<h2>{name}</h2>
			<ul>
				{#each list as d (`${d.text}\n${d.hint}`)}
					<li>
						<span>{d.hint ?? d.text}<small class="soft">{d.hint ? `For ${d.text} · ` : ''}{d.packs.join(', ')}</small></span>
						<b>{d.times} 👎</b>
					</li>
				{/each}
			</ul>
		{:else}
			<p>Nothing yet.</p>
		{/each}
	</main>
</div>

<style>
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	li {
		padding: 10px 14px;
		border-radius: 14px;
		background: var(--card);
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 12px;
		font-weight: 800;
	}
	span {
		min-width: 0;
		overflow-wrap: anywhere;
	}
	small {
		display: block;
		font-size: 13px;
	}
	b {
		flex-shrink: 0;
	}
</style>
