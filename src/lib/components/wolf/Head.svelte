<script lang="ts">
	import Timer from '../sheeple/Timer.svelte';
	import type { WolfProps } from './props.ts';

	let {
		title,
		text,
		view,
		link,
		onside,
		onzero,
		button = 'Card and notes',
		ring = false
	}: Pick<WolfProps, 'view' | 'link' | 'onside'> & {
		title: string;
		text: string;
		onzero?: () => void;
		button?: string;
		ring?: boolean;
	} = $props();
</script>

<div class="head">
	<div class="title">
		<h1>{title}</h1>
		<p class="help soft">{text}</p>
	</div>
	<div class="tools">
		{#if view.phaseEndsAt !== null}
			<Timer endsAt={view.phaseEndsAt} skew={link.skew} {onzero} {ring} />
		{/if}
		<button type="button" class="chip" onclick={onside}>{button}</button>
	</div>
</div>

<style>
	.head {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
		gap: 12px;
	}
	.title {
		min-width: 0;
	}
	.tools {
		flex-shrink: 0;
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: 8px;
	}
	@media (min-width: 760px) {
		.chip {
			display: none;
		}
	}
</style>
