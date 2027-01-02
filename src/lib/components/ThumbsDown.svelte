<script lang="ts">
	import { untrack } from 'svelte';
	import type { RoomLink } from '#lib/client/room.svelte.ts';

	/** A quiet way to say a question, word or hint fell flat. Nobody in the room sees it. */
	let {
		link,
		what,
		was,
		hint,
		name
	}: {
		link: RoomLink;
		what: 'question' | 'word' | 'category' | 'hint';
		was: boolean;
		/** The hint or category itself, when it isn't about the question or word. */
		hint?: string;
		/** Names the hint on the button, for when there are several. */
		name?: boolean;
	} = $props();
	let down = $state(untrack(() => was));
	async function flip() {
		const before = down;
		down = !down;
		if (!(await link.act('dislike', { on: down, hint })).ok) down = before;
	}
</script>

<div class="thumb">
	<button type="button" class={['chip', { dark: down }]} aria-pressed={down} onclick={flip}>
		<span aria-hidden="true">👎</span>
		{down ? `Thanks, we'll look at this ${what}` : name ? `Not a good ${what}: "${hint}"?` : `Not a good ${what}?`}
	</button>
</div>

<style>
	.thumb {
		text-align: center;
	}
</style>
