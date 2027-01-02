<script lang="ts">
	import { COLOURS, firstLetter } from '#lib/game/names.ts';
	let { name, colour, size = 34 }: { name: string; colour: number; size?: number } = $props();
</script>

<span
	aria-hidden="true"
	style:width="{size}px"
	style:height="{size}px"
	style:font-size="{size > 30 ? 15 : 13}px"
	style:background={COLOURS[colour]?.hex ?? '#b9c1e3'}>{firstLetter(name)}</span
>

<style>
	span {
		flex-shrink: 0;
		border-radius: 50%;
		display: flex;
		align-items: center;
		justify-content: center;
		font-weight: 800;
		color: #232a22;
	}
</style>
