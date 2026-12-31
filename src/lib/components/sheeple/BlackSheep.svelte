<script lang="ts">
	let { width, wool = '#FFFFFF' }: { width: number; wool?: string } = $props();
</script>

<svg {width} height={Math.round(width * 0.75)} viewBox="0 0 96 72" aria-hidden="true">
	<path d="M34 52 V68 M45 56 V68 M57 56 V68 M67 52 V68" stroke="#232A22" stroke-width="5" stroke-linecap="round" /><g fill="#232A22" stroke="#232A22" stroke-width="6"><circle cx="34" cy="36" r="16" /><circle cx="48" cy="28" r="18" /><circle cx="64" cy="34" r="16" /><circle cx="50" cy="44" r="18" /><circle cx="34" cy="44" r="13" /><circle cx="66" cy="44" r="13" /></g><g fill={wool}><circle cx="34" cy="36" r="16" /><circle cx="48" cy="28" r="18" /><circle cx="64" cy="34" r="16" /><circle cx="50" cy="44" r="18" /><circle cx="34" cy="44" r="13" /><circle cx="66" cy="44" r="13" /></g><ellipse cx="77" cy="33" rx="12" ry="15" fill="#232A22" stroke="#FFFFFF" stroke-width="2" /><ellipse cx="65" cy="25" rx="8" ry="4" fill="#232A22" transform="rotate(-20 65 25)" /><circle cx="80" cy="29" r="2.8" fill="#FFFFFF" />
</svg>
