<script lang="ts">
	import { COLOURS, NAME_MAX } from '#lib/game/names.ts';
	let {
		name = $bindable(),
		colour = $bindable(),
		error = ''
	}: { name: string; colour: number; error?: string } = $props();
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
	<legend>Your colour</legend>
	<div class="colours">
		{#each COLOURS as c, i (c.name)}
			<label>
				<input type="radio" name="colour" value={i} bind:group={colour} />
				<span class="dot" style:background={c.hex}></span>
				<span class="name">{c.name}</span>
			</label>
		{/each}
	</div>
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
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.colours label {
		position: relative;
		display: block;
		cursor: pointer;
	}
	.colours input {
		position: absolute;
		inset: 0;
		width: 48px;
		height: 48px;
		margin: 0;
		opacity: 0;
		cursor: pointer;
	}
	.dot {
		display: block;
		width: 48px;
		height: 48px;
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
