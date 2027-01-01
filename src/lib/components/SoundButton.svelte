<script lang="ts">
	import { onMount } from 'svelte';
	import { play, wakeSound } from '#lib/client/cue.ts';
	import { prefs, readPrefs, setPref } from '#lib/client/prefs.svelte.ts';
	import type { GameId } from '#lib/game/settings.ts';

	let { game }: { game: GameId } = $props();
	onMount(readPrefs);
	function flip() {
		setPref('sound', !prefs.sound);
		wakeSound();
		// A taste of it, so they know it worked.
		if (prefs.sound) play(game === 'wolf' ? 'turn' : 'baa');
	}
</script>

<button type="button" class={['chip', { prompt: !prefs.sound }]} onclick={flip}>
	<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
		<path d="M2 7v4h3l4 3.5v-11L5 7z" fill="currentColor" />
		<path d={prefs.sound ? 'M12 6.2a4 4 0 0 1 0 5.6M14.2 4a7 7 0 0 1 0 10' : 'M12 6.8l4 4.4M16 6.8l-4 4.4'} />
	</svg>
	{prefs.sound ? 'Sound is on' : 'Turn on sound'}
</button>

<style>
	.chip {
		display: inline-flex;
		align-items: center;
		gap: 8px;
	}
	.prompt {
		border-color: var(--main);
		background: var(--main);
		color: var(--main-ink);
	}
	path {
		fill: none;
		stroke: currentColor;
		stroke-width: 1.8;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	path:first-child {
		fill: currentColor;
	}
</style>
