<script lang="ts">
	import { CHAT_MAX } from '#lib/game/names.ts';
	import type { WolfProps } from './props.ts';

	let { act, draft }: Pick<WolfProps, 'act' | 'draft'> = $props();
	const id = $props.id();
	let busy = $state(false);

	async function send() {
		const saying = draft.text.trim();
		if (busy || !saying) return;
		busy = true;
		draft.text = '';
		if (!(await act('say', { text: saying }))) draft.text = saying;
		busy = false;
	}
</script>

<form
	onsubmit={(e) => {
		e.preventDefault();
		void send();
	}}
>
	<label for={id}>Say something</label>
	<div>
		<input
			{id}
			type="text"
			bind:value={draft.text}
			maxlength={CHAT_MAX}
			autocomplete="off"
			enterkeyhint="send"
		/>
		<button class="btn plain small" disabled={!draft.text.trim()}>Send</button>
	</div>
</form>

<style>
	label {
		font-size: 15px;
		font-weight: 800;
	}
	form div {
		margin-top: 6px;
		display: flex;
		gap: 8px;
	}
	form input {
		flex: 1;
		min-width: 0;
	}
	form .btn {
		min-height: 54px;
	}
</style>
