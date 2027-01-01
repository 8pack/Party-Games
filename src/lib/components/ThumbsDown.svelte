<script lang="ts">
	import { untrack } from 'svelte';
	import type { RoomLink } from '#lib/client/room.svelte.ts';

	/** A quiet way to say a question or word fell flat. Nobody in the room sees it. */
	let { link, what, was }: { link: RoomLink; what: 'question' | 'word'; was: boolean } = $props();
	let down = $state(untrack(() => was));
	async function flip() {
		const before = down;
		down = !down;
		if (!(await link.act('dislike', { on: down })).ok) down = before;
	}
</script>

<div class="thumb">
	<button type="button" class={['chip', { dark: down }]} aria-pressed={down} onclick={flip}>
		<span aria-hidden="true">👎</span>
		{down ? `Thanks, we'll look at this ${what}` : `Not a good ${what}?`}
	</button>
</div>

<style>
	.thumb {
		text-align: center;
	}
</style>
