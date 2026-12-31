<script lang="ts">
	import type { GameId } from '#lib/game/settings.ts';
	let { game, width }: { game: GameId; width: number } = $props();
</script>

{#if game === 'wolf'}
	<svg {width} height={Math.round(width * 0.84)} viewBox="0 0 100 84" aria-hidden="true">
		<g fill="#12172E" stroke="#12172E" stroke-width="5"><circle cx="22" cy="46" r="15"/><circle cx="33" cy="28" r="15"/><circle cx="50" cy="20" r="15"/><circle cx="67" cy="28" r="15"/><circle cx="78" cy="46" r="15"/><circle cx="67" cy="62" r="14"/><circle cx="33" cy="62" r="14"/><circle cx="50" cy="44" r="26"/></g><g fill="#FFFFFF"><circle cx="22" cy="46" r="15"/><circle cx="33" cy="28" r="15"/><circle cx="50" cy="20" r="15"/><circle cx="67" cy="28" r="15"/><circle cx="78" cy="46" r="15"/><circle cx="67" cy="62" r="14"/><circle cx="33" cy="62" r="14"/><circle cx="50" cy="44" r="26"/></g><path d="M32 40L27 13L46 29ZM68 40L73 13L54 29Z" fill="#7C86A8" stroke="#12172E" stroke-width="3" stroke-linejoin="round"/><path d="M29 38Q50 24 71 38L64 58Q50 80 36 58Z" fill="#7C86A8" stroke="#12172E" stroke-width="3" stroke-linejoin="round"/><path d="M40 58Q50 50 60 58Q56 72 50 72Q44 72 40 58Z" fill="#E3E7F3"/><ellipse cx="50" cy="58" rx="4.5" ry="3.2" fill="#12172E"/><path d="M36 42L47 46Q42 52 36 42ZM64 42L53 46Q58 52 64 42Z" fill="#FFD86B" stroke="#12172E" stroke-width="1.6" stroke-linejoin="round"/>
	</svg>
{:else}
	<svg {width} height={Math.round(width * 0.75)} viewBox="0 0 96 72" aria-hidden="true">
		<path d="M34 52 V68 M45 56 V68 M57 56 V68 M67 52 V68" stroke="#232A22" stroke-width="5" stroke-linecap="round"/><g fill="#232A22" stroke="#232A22" stroke-width="6"><circle cx="34" cy="36" r="16"/><circle cx="48" cy="28" r="18"/><circle cx="64" cy="34" r="16"/><circle cx="50" cy="44" r="18"/><circle cx="34" cy="44" r="13"/><circle cx="66" cy="44" r="13"/></g><g fill="#FFFFFF"><circle cx="34" cy="36" r="16"/><circle cx="48" cy="28" r="18"/><circle cx="64" cy="34" r="16"/><circle cx="50" cy="44" r="18"/><circle cx="34" cy="44" r="13"/><circle cx="66" cy="44" r="13"/></g><ellipse cx="77" cy="33" rx="12" ry="15" fill="#232A22" stroke="#FFFFFF" stroke-width="2"/><ellipse cx="65" cy="25" rx="8" ry="4" fill="#232A22" transform="rotate(-20 65 25)"/><circle cx="80" cy="29" r="2.8" fill="#FFFFFF"/>
	</svg>
{/if}

<style>
	svg {
		flex-shrink: 0;
	}
</style>
