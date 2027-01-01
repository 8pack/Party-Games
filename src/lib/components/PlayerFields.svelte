<script lang="ts">
	import { COLOURS, NAME_MAX } from '#lib/game/names.ts';
	let {
		name = $bindable(),
		colour = $bindable(),
		used = [],
		error = '',
		onpick
	}: { name: string; colour: number; used?: number[]; error?: string; onpick?: () => void } = $props();

	/** Around the colour wheel from blue, through purple, red, yellow and green. White and grey come last. */
	const BLUE = 200;
	function place(hex: string) {
		const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
		const [top, spread] = [Math.max(r, g, b), Math.max(r, g, b) - Math.min(r, g, b)];
		if (spread < 20) return 999 - top;
		const at = top === r ? (g - b) / spread : top === g ? 2 + (b - r) / spread : 4 + (r - g) / spread;
		return (at * 60 + 720 - BLUE) % 360;
	}
	const shown = COLOURS.map((c, i) => ({ ...c, i })).sort((a, b) => place(a.hex) - place(b.hex));
</script>

<div class="field">
	<label for="name">Your name</label>
	<input
		id="name"
		type="text"
		bind:value={name}
		maxlength={NAME_MAX}
		autocomplete="off"
		autocapitalize="words"
		aria-describedby="name-help"
	/>
	<div id="name-help" class="bad" role="status">{error}</div>
</div>
<fieldset>
	<legend>Your colour: {COLOURS[colour]?.name}</legend>
	<div class="colours">
		{#each shown as c (c.i)}
			{const gone = $derived(used.includes(c.i) && c.i !== colour)}
			<label class={{ gone }} title={gone ? `${c.name} is taken` : c.name}>
				<input type="radio" name="colour" value={c.i} disabled={gone} bind:group={colour} onchange={onpick} />
				<span class="dot" style:background={c.hex}></span>
				<span class="name">{c.name}{gone ? ', taken' : ''}</span>
			</label>
		{/each}
	</div>
	{#if used.length}<p class="soft">Crossed-out colours are taken.</p>{/if}
</fieldset>

<style>
	.field {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.field label,
	legend {
		font-size: 15px;
		font-weight: 800;
	}
	#name {
		height: 56px;
		width: 100%;
		border-radius: 14px;
		border: 2px solid #232a22;
		background: #ffffff;
		color: #232a22;
		padding: 0 16px;
		font: 700 18px var(--text);
	}
	#name-help {
		min-height: 20px;
	}
	fieldset {
		border: 0;
		margin: 0;
		padding: 0;
	}
	legend {
		padding: 0;
		margin-bottom: 8px;
	}
	.colours {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(44px, 1fr));
	}
	fieldset p {
		margin-top: 6px;
		font-size: 14px;
	}
	.colours label {
		position: relative;
		height: 44px;
		display: grid;
		place-items: center;
		cursor: pointer;
	}
	.colours .gone,
	.gone input {
		cursor: not-allowed;
	}
	.gone .dot {
		opacity: 0.35;
	}
	.gone::after {
		content: '';
		position: absolute;
		width: 40px;
		height: 3px;
		border-radius: 2px;
		background: var(--ink);
		transform: rotate(-45deg);
	}
	.colours input {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		margin: 0;
		opacity: 0;
		cursor: pointer;
	}
	.dot {
		display: block;
		width: 38px;
		height: 38px;
		border-radius: 50%;
		border: 2px solid #7f8f78;
	}
	input:checked + .dot {
		border: 5px solid var(--ink);
	}
	input:focus-visible + .dot {
		outline: 3px solid var(--ring);
		outline-offset: 3px;
	}
	.name {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
	}
</style>
