<script lang="ts">
	let {
		label,
		note,
		value,
		values,
		text = String,
		onpick
	}: {
		label: string;
		note: string;
		value: number;
		/** Every allowed value, smallest first. */
		values: readonly number[];
		text?: (value: number) => string;
		onpick: (value: number) => void;
	} = $props();
	const at = $derived(values.indexOf(value));
</script>

<div class="card">
	<div class="label">{label}<small class="soft">{note}</small></div>
	<button
		type="button"
		aria-label="{label}: less"
		disabled={at <= 0}
		onclick={() => onpick(values[at - 1])}>−</button
	>
	<span aria-live="polite">{text(value)}</span>
	<button
		type="button"
		aria-label="{label}: more"
		disabled={at >= values.length - 1}
		onclick={() => onpick(values[at + 1])}>+</button
	>
</div>

<style>
	.card {
		display: flex;
		align-items: center;
		gap: 12px;
		flex-shrink: 0;
	}
	.label {
		flex: 1;
		min-width: 0;
		font-size: 16px;
		font-weight: 800;
		line-height: 1.35;
	}
	small {
		display: block;
		font-size: 13px;
		font-weight: 700;
	}
	button {
		width: 44px;
		height: 44px;
		flex-shrink: 0;
		border-radius: 50%;
		border: 2px solid var(--ink);
		background: transparent;
		padding: 0;
		font: 700 24px/1 var(--title);
	}
	button:disabled {
		opacity: 0.35;
		cursor: default;
	}
	span {
		min-width: 44px;
		text-align: center;
		font: 700 20px var(--title);
	}
</style>
