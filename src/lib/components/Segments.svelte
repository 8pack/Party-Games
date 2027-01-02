<script lang="ts" generics="T extends string">
	let {
		label,
		options,
		value,
		onpick,
		inset = false,
		columns = options.length
	}: {
		label: string;
		options: readonly { id: T; name: string }[];
		value: T;
		onpick: (id: T) => void;
		inset?: boolean;
		/** Fewer than there are options makes more rows. */
		columns?: number;
	} = $props();
</script>

<div role="group" aria-label={label} class={{ inset, rows: columns < options.length }} style:--n={columns}>
	{#each options as o (o.id)}
		<button type="button" aria-pressed={value === o.id} onclick={() => onpick(o.id)}>{o.name}</button>
	{/each}
</div>

<style>
	div {
		display: grid;
		grid-template-columns: repeat(var(--n), minmax(0, 1fr));
		gap: 4px;
		padding: 4px;
		border-radius: 999px;
		background: var(--seg);
		flex-shrink: 0;
	}
	div.rows {
		border-radius: 26px;
	}
	div.inset {
		background: var(--bg);
	}
	button {
		min-height: 44px;
		padding: 0 4px;
		border: 0;
		border-radius: 999px;
		background: transparent;
		color: var(--ink);
		font: 800 15px var(--text);
	}
	button[aria-pressed='true'] {
		background: var(--seg-on);
		color: var(--seg-on-ink);
	}
</style>
