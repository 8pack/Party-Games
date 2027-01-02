import type { GameId } from './settings.ts';

export const RULES: Record<GameId, string[]> = {
	sheeple: [
		'Write the answer you think most people will write.',
		"If you're in the biggest group, you win a ball of wool. A tie for biggest wins nothing.",
		"If yours is the only answer nobody shares, you're the Black Sheep. You can't win until someone else takes over.",
		'First to the wool goal wins.'
	],
	wolf: [
		'Everyone sees the same secret word, except the wolf. There is at most 1 wolf for every 5 players, and nobody is a wolf more than 2 times in a row.',
		"Take turns giving a short clue, for as many clue rounds as the host sets. Prove you know the word, but don't help the wolf work it out. You can't repeat a word someone has already said. Online, a wolf who types the exact word is told in private, so they can pick another clue.",
		"Talk it over, then vote for who you think the wolf is. If there's more than one, everyone picks that many people, and that many are voted out.",
		'Each wolf you catch wins every sheep 1 point. A wolf that gets away wins 2. Anyone tied for the last place out stays in.',
		"With wolf redemption on, a caught wolf gets one guess at the word. If it isn't exact, everyone else decides whether it's close enough. A right guess wins the wolf 1 point. A wrong one wins every sheep 1 more.",
		'The first to enough points wins: 8, unless the host changes it. People level at the top share the win.'
	]
};
