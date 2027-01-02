<script lang="ts">
	import type { WolfView } from '#lib/game/types.ts';
	import { people, peopleIn, was, type WolfProps } from './props.ts';

	let { game, who, live = false }: { game: WolfView; who: WolfProps['who']; live?: boolean } = $props();
	const { wolves, out, caught, right, voted } = $derived(game.reveal!);
	const many = $derived(wolves.length > 1);
	const wolvesWere = $derived(
		`${people(wolves, who)} ${was(wolves, who)} the ${many ? 'wolves' : 'wolf'}`
	);
	const title = $derived(
		live
			? wolvesWere
			: !caught.length
				? `The ${many ? 'wolves' : 'wolf'} got away`
				: !many
					? 'The room caught the wolf!'
					: caught.length === wolves.length
						? 'The room caught every wolf!'
						: `The room caught ${caught.length} of ${wolves.length} wolves`
	);
	const innocent = $derived(out.filter((id) => !wolves.includes(id)));
	const vote = $derived(
		!voted
			? live
				? ''
				: 'Nobody voted.'
			: !out.length
				? `The vote was tied${live ? `, so the ${many ? 'wolves' : 'wolf'} got away` : ''}.`
				: live
					? `The room picked ${peopleIn(out, who)}. ${
							many
								? `${caught.length} of ${wolves.length} wolves caught.`
								: caught.length
									? 'Caught!'
									: 'The wolf got away.'
						}`
					: innocent.length
						? `${people(innocent, who)} ${was(innocent, who)} voted out, but innocent.`
						: ''
	);
	const guesses = $derived(
		caught.flatMap((id) => {
			if (!game.redemption) return [];
			const text = game.result?.guesses[id];
			if (live) return right.includes(id) ? [`${who(id)} guessed the word.`] : [];
			const name = who(id);
			if (!text) return [`${name} didn't guess in time, so every sheep wins 1 more point.`];
			if (!right.includes(id))
				return [`${name} guessed "${text}". The room said that doesn't count, so every sheep wins 1 more point.`];
			return game.result!.close.includes(id)
				? [`${name} guessed "${text}". The room said that counts, so ${name === 'You' ? 'you win' : 'they win'} 1 point.`]
				: [`${name} guessed it, and ${name === 'You' ? 'win' : 'wins'} 1 point.`];
		})
	);
</script>

<h1>{title}</h1>
{#each [...(live ? [] : [`${wolvesWere}.`]), vote, ...guesses].filter(Boolean) as line (line)}
	<p class="help">{line}</p>
{/each}

<style>
	h1 {
		margin-top: 6px;
	}
	.help {
		overflow-wrap: anywhere;
	}
</style>
