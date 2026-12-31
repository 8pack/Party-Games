<script lang="ts">
	import type { Snippet } from 'svelte';
	let {
		code = $bindable(),
		label = 'Room code',
		error = '',
		help = '',
		oninput,
		children
	}: {
		code: string;
		label?: string;
		error?: string;
		help?: string;
		oninput?: () => void;
		children?: Snippet;
	} = $props();
</script>

<div class="field">
	<label for="code">{label}</label>
	<input
		id="code"
		type="text"
		value={code}
		oninput={(e) => {
			code = e.currentTarget.value.replace(/[^a-z]/gi, '').slice(0, 4).toUpperCase();
			e.currentTarget.value = code;
			oninput?.();
		}}
		autocomplete="off"
		autocapitalize="characters"
		autocorrect="off"
		spellcheck="false"
		aria-describedby="code-help"
	/>
	<div id="code-help" class={{ bad: !!error }} role="status">{error || help}</div>
	{@render children?.()}
</div>

<style>
	.field {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	label {
		font-size: 15px;
		font-weight: 800;
	}
	input {
		height: 72px;
		width: 100%;
		border-radius: 14px;
		border: 2px solid #232a22;
		background: #ffffff;
		color: #232a22;
		padding: 0 16px;
		text-align: center;
		text-transform: uppercase;
		letter-spacing: 10px;
		font: 700 38px var(--title);
	}
	#code-help {
		min-height: 20px;
		font-size: 14px;
		font-weight: 800;
	}
</style>
