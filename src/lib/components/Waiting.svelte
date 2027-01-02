<script lang="ts">
	import type { RoomView } from '#lib/game/types.ts';

	/** For the host: takes someone who has wandered off out of the game, so it doesn't wait for them. */
	let {
		view,
		act,
		ids,
		all
	}: {
		view: RoomView;
		act: (type: string, data?: Record<string, unknown>) => Promise<unknown>;
		/** Who the game is waiting for. */
		ids: string[];
		/** False while the host is still busy themself. Then only people who have lost connection are listed. */
		all: boolean;
	} = $props();
	const list = $derived(
		view.you !== view.hostId
			? []
			: view.players.filter((p) => p.id !== view.you && ids.includes(p.id) && (all || !p.connected))
	);
	let asking = $state('');
	const asked = $derived(list.find((p) => p.id === asking));
	async function remove(player: string) {
		asking = '';
		await act('remove', { player });
	}
</script>

{#if list.length}
	<div class="waiting" role="group" aria-label="Players who haven't gone yet">
		{#if asked}
			<p>Remove {asked.name}? They need the code to come back.</p>
			<button type="button" class="chip" {@attach (keep) => keep.focus({ preventScroll: true })} onclick={() => (asking = '')}>Keep</button>
			<button type="button" class="chip dark" onclick={() => remove(asked.id)}>Yes, remove</button>
		{:else}
			<p>Has someone left? Take them out of the game:</p>
			{#each list as p (p.id)}
				<button type="button" class="chip" aria-label="Remove {p.name}" title="Remove" onclick={() => (asking = p.id)}>
					{p.name}{p.connected ? '' : ' (reconnecting)'}
					<svg width="10" height="10" viewBox="0 0 12 12" aria-hidden="true"><path d="M1 1l10 10M11 1L1 11" /></svg>
				</button>
			{/each}
		{/if}
	</div>
{/if}

<style>
	.waiting {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 8px;
	}
	p {
		flex: 1 1 100%;
		text-align: center;
		overflow-wrap: anywhere;
		font-size: 14px;
		font-weight: 800;
	}
	.chip {
		max-width: 100%;
		overflow-wrap: anywhere;
	}
	svg {
		margin-left: 6px;
		stroke: currentColor;
		stroke-width: 2.2;
		stroke-linecap: round;
	}
</style>
