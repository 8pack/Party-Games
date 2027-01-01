<script lang="ts">
	/** The host's way out of a question or word that isn't working. It asks first. */
	let { what, onskip }: { what: 'question' | 'word'; onskip: () => unknown } = $props();
	let asking = $state(false);
</script>

<div class={['skip', { asking }]}>
	{#if asking}
		<span>Skip it? Nobody scores, and everyone gets a new {what}.</span>
		<button type="button" class="chip" {@attach (keep) => keep.focus()} onclick={() => (asking = false)}>Keep it</button>
		<button type="button" class="chip dark" onclick={onskip}>Yes, skip</button>
	{:else}
		<button type="button" class="chip" onclick={() => (asking = true)}>Skip this {what}</button>
	{/if}
</div>

<style>
	.skip {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		align-items: center;
		gap: 8px;
	}
	.asking {
		padding: 10px 12px;
		border-radius: 18px;
		background: var(--card);
	}
	span {
		flex: 1 1 100%;
		text-align: center;
		font-size: 15px;
		font-weight: 800;
	}
</style>
