<script lang="ts">
	// The host matches answers here. Everyone else watches the same list.
	import { onMount } from 'svelte';
	import { matchMode, setMatchMode } from '#lib/client/device.ts';
	import Members from './Members.svelte';
	import { hostName, plural, type RoundProps } from './props.ts';

	let { view, game, isHost, act, who }: RoundProps = $props();
	const board = $derived(game.board!);

	let mode = $state<'tap' | 'drag'>('drag');
	onMount(() => (mode = matchMode()));
	const isDrag = $derived(mode === 'drag');
	let chosen = $state<string | null>(null);
	const picked = $derived(board.groups.some((g) => g.key === chosen) ? chosen : null);

	function switchMode() {
		setMatchMode((mode = isDrag ? 'tap' : 'drag'));
		chosen = null;
	}
	const match = (a: string, b: string) => {
		chosen = null;
		void act('match', { a, b });
	};
	function pick(event: MouseEvent, key: string) {
		// When dragging is on, a click with no pointer is Enter or Space, so the keyboard still works.
		if (!isHost || (isDrag && event.detail > 0)) return;
		if (!picked || picked === key) chosen = picked ? null : key;
		else match(picked, key);
	}

	// ---- Dragging. A mouse or the dotted handle drags at once. Elsewhere, a finger presses and
	// holds first, so the page can still scroll. ----
	const HOLD = 250;
	const EDGE = 90;
	interface Grab {
		key: string;
		pointer: number;
		box: HTMLElement;
		startX: number;
		startY: number;
		scroll: number;
		x: number;
		y: number;
		ready: boolean;
		hold?: ReturnType<typeof setTimeout>;
	}
	let grab: Grab | null = null;
	let frame = 0;
	let drag = $state.raw<{ key: string; dx: number; dy: number; over: string | null } | null>(null);

	function down(e: PointerEvent, key: string) {
		if (!isHost || !isDrag || e.button > 0 || grab) return;
		const box = e.currentTarget as HTMLElement;
		const atOnce = e.pointerType === 'mouse' || !!(e.target as Element).closest('.grip');
		grab = {
			key, pointer: e.pointerId, box, startX: e.clientX, startY: e.clientY,
			scroll: scrollY, x: e.clientX, y: e.clientY, ready: atOnce
		};
		if (atOnce) box.setPointerCapture(e.pointerId);
		else
			grab.hold = setTimeout(() => {
				if (!grab) return;
				grab.ready = true;
				grab.box.setPointerCapture(grab.pointer);
				lift();
			}, HOLD);
	}
	function move(e: PointerEvent) {
		if (!grab || e.pointerId !== grab.pointer) return;
		grab.x = e.clientX;
		grab.y = e.clientY;
		const far = Math.hypot(grab.x - grab.startX, grab.y - grab.startY);
		if (!grab.ready) return void (far > 10 && drop()); // they are scrolling
		if (drag) place();
		else if (far > 6) lift();
	}
	function lift() {
		chosen = null;
		place();
		frame = requestAnimationFrame(scrollNearEdge);
	}
	function place() {
		const { key, x, y, startX, startY, scroll } = grab!;
		const over = document
			.elementsFromPoint(x, y)
			.map((el) => el.closest<HTMLElement>('[data-key]')?.dataset.key)
			.find((k) => k !== undefined && k !== key);
		drag = { key, dx: x - startX, dy: y - startY + scrollY - scroll, over: over ?? null };
	}
	function scrollNearEdge() {
		if (!grab || !drag) return;
		const up = EDGE - grab.y;
		const below = grab.y - (innerHeight - EDGE - 40);
		const by = up > 0 ? -up : below > 0 ? below : 0;
		if (by) {
			scrollBy(0, Math.max(-12, Math.min(12, by / 5)));
			place();
		}
		frame = requestAnimationFrame(scrollNearEdge);
	}
	function up(e: PointerEvent) {
		if (e.pointerId !== grab?.pointer) return;
		const { key, over } = drag ?? {};
		drop();
		if (key && over) match(over, key);
	}
	function drop() {
		clearTimeout(grab?.hold);
		cancelAnimationFrame(frame);
		grab = null;
		drag = null;
	}
	onMount(() => {
		// Once an answer is lifted, the page must stay still under the finger.
		const still = (e: TouchEvent) => {
			if (drag && e.cancelable) e.preventDefault();
		};
		document.addEventListener('touchmove', still, { passive: false });
		return () => {
			document.removeEventListener('touchmove', still);
			drop();
		};
	});

	const tag = (key: string, same: boolean) =>
		drag?.over === key ? 'Drop to match' : picked === key ? 'Selected' : same ? 'Same answer' : '';
</script>

<main class="play">
	<div class="a">
		<div>
			<p class="asked">{game.question}</p>
			<h1>{isHost ? 'Match the answers' : 'The answers are in'}</h1>
			<p class="help">
				{#if !board.groups.length}
					Nobody answered this one.
				{:else if isHost}
					Identical answers are already together. {isDrag
						? 'Drag one answer onto another to match them.'
						: 'Tap two answers to match them.'}
				{:else}
					{hostName(view)} is matching the ones that mean the same thing.
				{/if}
			</p>
			{#if isHost && board.groups.length > 1}
				<button type="button" class="switch" onclick={switchMode}>
					{isDrag ? 'Tap to match instead' : 'Drag to match instead'}
				</button>
			{/if}
		</div>
		<div class="groups second">
			{#each board.groups as g (g.key)}
				{const held = $derived(drag?.key === g.key)}
				<div
					class={['group', { held, over: drag?.over === g.key, picked: picked === g.key }]}
					data-key={g.key}
					style:transform={held ? `translate(${drag!.dx}px, ${drag!.dy}px) rotate(-2deg) scale(.9)` : null}
				>
					<!-- svelte-ignore a11y_no_static_element_interactions -->
					<svelte:element
						this={isHost ? 'button' : 'div'}
						class={['face', { drags: isHost && isDrag }]}
						type={isHost ? 'button' : undefined}
						aria-pressed={isHost ? picked === g.key : undefined}
						onclick={(e: MouseEvent) => pick(e, g.key)}
						onpointerdown={(e: PointerEvent) => down(e, g.key)}
						onpointermove={move}
						onpointerup={up}
						onpointercancel={drop}
						oncontextmenu={(e: Event) => isHost && isDrag && e.preventDefault()}
					>
						<span class="text">
							<strong>{g.label}</strong>
							<Members {view} {who} list={g.members} />
						</span>
						<span class="tag">{tag(g.key, g.same)}</span>
						{#if isHost && isDrag}
							<span class="grip">
								<svg width="14" height="22" viewBox="0 0 14 22" aria-hidden="true">
									{#each [4, 11, 18] as y (y)}<circle cx="3" cy={y} r="2" /><circle cx="11" cy={y} r="2" />{/each}
								</svg>
							</span>
						{/if}
					</svelte:element>
					{#each board.matches.filter((m) => m.group === g.key) as m (m.id)}
						<div class="match">
							<span>Proposed: {m.from} → {m.to}</span>
							{#if isHost}
								<button type="button" class="chip" aria-label="Undo {m.from} and {m.to}" onclick={() => act('undo', { id: m.id })}>
									Undo
								</button>
							{/if}
						</div>
					{/each}
				</div>
			{/each}
			{#if board.blank.length}
				<div class="soft blank">No answer from <Members {view} {who} list={board.blank.map((player) => ({ player }))} /></div>
			{/if}
		</div>
	</div>
	<div class="b">
		{#each board.typos as t (t.id)}
			<div class="typo first">
				<div>Possible typo: {t.from} and {t.to}</div>
				<div class="pair">
					<button type="button" class="chip dark" onclick={() => match(t.a, t.b)}>Match them</button>
					<button type="button" class="chip" onclick={() => act('apart', { id: t.id })}>
						Keep separate
					</button>
				</div>
			</div>
		{/each}
		<div class="dock">
			{#if isHost}
				<button type="button" class="btn" onclick={() => act('toVote')}>
					{board.matches.length
						? `Send ${plural(board.matches.length, 'match', 'matches')} to vote`
						: 'Show results'}
				</button>
			{:else}
				<div class="wait" role="status">You'll vote on any matches next.</div>
			{/if}
		</div>
	</div>
</main>

<style>
	.switch {
		min-height: 44px;
		padding: 0;
		border: 0;
		background: transparent;
		color: var(--link);
		font: 800 14px var(--text);
	}
	.groups {
		display: grid;
		gap: 10px;
		align-items: start;
	}
	.group {
		position: relative;
		border: 3px solid var(--card);
		border-radius: 16px;
		background: var(--card);
	}
	.picked,
	.held,
	.over {
		border-color: var(--ink);
	}
	.over {
		background: #ffc93c;
	}
	.held {
		z-index: 5;
		opacity: 0.88;
		box-shadow: 0 10px 24px rgb(35 42 34 / 0.3);
	}
	.face {
		position: relative;
		width: 100%;
		min-height: 52px;
		padding: 8px 14px;
		border: 0;
		border-radius: 13px;
		background: transparent;
		text-align: left;
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.drags {
		cursor: grab;
		padding-right: 0;
		user-select: none;
		-webkit-user-select: none;
		-webkit-touch-callout: none;
	}
	.text {
		flex: 1;
		min-width: 0;
		font-size: 13px;
		overflow-wrap: anywhere;
	}
	strong {
		display: block;
		margin-bottom: 4px;
		font: 700 19px/1.3 var(--title);
	}
	.tag {
		flex-shrink: 0;
		font-size: 12px;
		font-weight: 800;
		color: #1f4a27;
	}
	.grip {
		align-self: stretch;
		min-width: 44px;
		min-height: 44px;
		display: flex;
		align-items: center;
		justify-content: center;
		touch-action: none;
	}
	.grip svg {
		fill: var(--soft);
	}
	.match {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 8px;
		min-height: 36px;
		padding: 0 8px 8px 14px;
		font-size: 13px;
		font-weight: 800;
	}
	.match span {
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.typo {
		padding: 12px 14px;
		border-radius: 16px;
		background: #ffc93c;
		display: flex;
		flex-direction: column;
		gap: 8px;
		font-size: 15px;
		font-weight: 800;
		overflow-wrap: anywhere;
	}
	.typo .chip:not(.dark) {
		background: transparent;
	}
	.blank {
		display: grid;
		gap: 6px;
		font-size: 13px;
		font-weight: 800;
	}
	@media (min-width: 760px) {
		.groups {
			grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
			gap: 14px;
		}
		.face {
			min-height: 88px;
		}
		strong {
			font-size: 24px;
		}
	}
</style>
