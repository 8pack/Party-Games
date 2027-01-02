// The step-by-step guide in the lobby. It follows the room's own settings.
import { MAX_PLAYERS, wolfGoal, wolvesFor, type GameId, type SheepleSettings, type WolfSettings } from './settings.ts';

export interface GuideStep {
	title: string;
	text: string;
	/** Something to try. Each choice has its own reply. */
	play?: { ask: string; choices: { name: string; reply: string }[] };
}

export function guideFor(
	game: GameId,
	settings: SheepleSettings | WolfSettings,
	players = MAX_PLAYERS
): GuideStep[] {
	if (game === 'sheeple') return sheepleGuide(settings as SheepleSettings);
	const wolf = settings as WolfSettings;
	return wolfGuide({ ...wolf, wolves: wolvesFor(wolf.wolves, players) });
}

const sheepleGuide = ({ mode, goal }: SheepleSettings): GuideStep[] => [
	{
		title: 'Think like the flock',
		text: `Everyone gets the same question. ${mode === 'live' ? 'Write your answer on paper.' : 'Type your answer in secret.'} Don't look for the best one. Give the answer you think most people will give.`,
		play: {
			ask: 'Try it: what do you spread on toast?',
			choices: [
				{ name: 'Butter', reply: 'Ava, Ben and Cleo said butter too. Yours is the biggest group, so each of you wins 1 wool!' },
				{ name: 'Jam', reply: 'Only Dan said jam with you, and three people said butter. No wool this time.' },
				{ name: 'Mustard', reply: "Nobody else said mustard, and everyone else had company. You're the Black Sheep!" }
			]
		}
	},
	{
		title: 'Win wool together',
		text: "Everyone in the biggest group wins 1 ball of wool. If two groups tie for biggest, or nobody's answers match, no one wins any."
	},
	{
		title: 'Watch out for the Black Sheep',
		text: "If you're the only player whose answer nobody shares, you become the Black Sheep. You can still collect wool, but you can't win until someone else takes over."
	},
	mode === 'live'
		? {
				title: 'Show your answers',
				text: 'Everyone shows their paper at the same time. The host taps who won wool and who is the Black Sheep. Agree out loud if two answers mean the same thing.'
			}
		: {
				title: 'Same or different?',
				text: 'The host matches answers that mean the same thing, and everyone else votes on each match. It needs more than half of the votes.',
				play: {
					ask: 'Try it: is "Tele" the same as "TV"?',
					choices: [
						{ name: 'Same answer', reply: 'If most people agree, the two groups become one.' },
						{ name: 'Different', reply: 'If most people agree, or the vote is tied, they stay apart.' }
					]
				}
			},
	{
		title: `First to ${goal} wool wins`,
		text: `Get to ${goal} wool, be ahead of everyone else, and don't be the Black Sheep. If it's a tie at the top, you keep going until someone leads.`
	}
];

function wolfGuide(s: WolfSettings): GuideStep[] {
	const live = s.mode === 'live';
	const many = s.wolves > 1;
	const sees = {
		nothing: 'No word, and no help at all.',
		category: 'No word, only its category: "Food".',
		hint: 'No word, only a hint you could say: "Tasty".',
		both: 'No word, only its category, "Food", and a hint you could say, "Tasty".'
	}[s.sees];
	const steps: GuideStep[] = [
		{
			title: many ? 'One word, and some wolves' : 'One word, one wolf',
			text: `Everyone gets the same secret word, except the ${many ? `${s.wolves} wolves` : 'wolf'}. Look at your card, and keep it to yourself. Nobody is a wolf more than 2 times in a row.`,
			play: {
				ask: 'Try it: turn over a card.',
				choices: [
					{ name: "A sheep's card", reply: `The word is "Pizza". Help the other sheep find the ${many ? 'wolves' : 'wolf'}.` },
					{ name: "A wolf's card", reply: `${sees} Blend in, and work out the word from the clues.` }
				]
			}
		},
		{
			title: 'Give a clue',
			text: `Take turns ${live ? 'saying' : 'typing'} a short clue, for ${s.rounds} ${s.rounds > 1 ? 'rounds' : 'round'}. Show that you know the word without giving it away. ${live ? "Don't say" : "You can't use"} the word itself, or repeat a clue.${live ? '' : ' If a wolf types the exact word, only they are told, so they can pick something else.'}${live ? '' : s.clueTime ? ' If someone is slow, Baa at them. Run out of time and you miss your turn.' : ' If someone is slow, Baa at them.'}`,
			play: {
				ask: 'Try it: the word is "Pizza". Which clue is best?',
				choices: [
					{ name: 'Italian bread with cheese', reply: 'Too easy. Now the wolf knows the word as well.' },
					{ name: 'Slice', reply: 'Nice! Anyone with the word gets it, and it tells the wolf very little.' },
					{ name: 'Nice', reply: 'Too vague. The others may think you are the wolf.' }
				]
			}
		},
		{
			title: many ? 'Find the wolves' : 'Find the wolf',
			text: `${live ? 'Talk it over, then go around the room and vote out loud.' : s.talkTime ? 'Talk it over in the chat, then vote in secret.' : 'When the clues are done, vote in secret.'} ${many ? `Pick ${s.wolves} people each.` : 'The player with the most votes is out.'} In a tie, the ${many ? 'tied players stay in' : 'wolf gets away'}.`,
			play: {
				ask: 'Try it: the word is "Pizza". Who is the wolf?',
				choices: [
					{ name: 'Ava: "Slice"', reply: 'Ava is a sheep. Slices go with pizza. Look for a clue that fits almost anything.' },
					{ name: 'Ben: "Tasty"', reply: 'You caught the wolf! "Tasty" fits any food, so Ben was guessing.' },
					{ name: 'Cleo: "Oven"', reply: 'Cleo is a sheep. Pizza comes out of an oven. Look for a clue that fits almost anything.' }
				]
			}
		}
	];
	if (s.redemption)
		steps.push({
			title: 'One last guess',
			text: `A caught wolf gets one guess at the word${live ? ', out loud' : ''}. If they're right, they win 1 point. If they're wrong, every sheep wins 1 more.${live ? '' : ' If it isn\'t exactly the word, everyone else votes on whether it\'s close enough.'}`
		});
	const goal = wolfGoal(s);
	if (!live || s.keepScore) {
		steps.push({
			title: 'Points',
			text: `Every sheep wins 1 point for each wolf the room catches. A wolf who gets away wins 2. Then ${live ? 'the host deals' : 'everyone gets'} a new word, and the points add up${goal ? '' : ' until the host ends the game'}.`
		});
		if (goal)
			steps.push({
				title: `First to ${goal} points wins`,
				text: `The game ends after the round where someone reaches ${goal} points. Whoever has the most wins, and if people are level at the top, they share the win.`
			});
	}
	return steps;
}
