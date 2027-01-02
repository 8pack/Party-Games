// What the TV shows for each moment of a game. It is built from the TV's own view of the room,
// which only holds what everyone may see.
import { wolfGoal, wolfHelp, type SheepleSettings, type WolfSettings } from './settings.ts';
import { playedLines } from './awards.ts';
import { toldLines } from './wolf.ts';
import type { RoomView, SheepleView, WolfView } from './types.ts';

export interface Scene {
	/** 'big' centres the title. 'list' gives the rows more room. */
	kind: 'big' | 'list';
	kicker: string;
	title: string;
	rows: TvRow[];
	cols?: number;
}
export interface TvRow {
	name: string;
	text: string;
	/** Every clue a player has given. Null is a turn they missed. */
	clues?: (string | null)[];
	mark?: 'main' | 'white';
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const join = (names: string[]) =>
	names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

/** One scene, or a few that take turns on screen. */
export function scenesOf(view: RoomView): Scene[] {
	if (view.awards)
		return [
			{
				kind: 'big',
				kicker: ['The end-of-night awards', ...playedLines(view.played)].join(' · '),
				title: 'And the winners are...',
				rows: view.awards.map((a) => ({ name: a.title, text: join(a.names), mark: 'main' })),
				cols: view.awards.length > 1 ? 2 : 1
			}
		];
	if (view.sheeple) return sheepleScenes(view, view.sheeple);
	if (view.wolf) return wolfScenes(view, view.wolf);
	return [];
}

const ranked = (view: RoomView) =>
	view.players.filter((p) => p.score !== null).sort((a, b) => b.score! - a.score!);

function scoreRows(view: RoomView, note: (id: string) => string = () => ''): TvRow[] {
	const list = ranked(view);
	return list.map((p) => ({
		name: p.name + note(p.id),
		text: String(p.score),
		mark: p.score && p.score === list[0].score ? 'main' : undefined
	}));
}

function sheepleScenes(view: RoomView, game: SheepleView): Scene[] {
	const who = (id: string) =>
		view.players.find((p) => p.id === id)?.name ?? game.names[id] ?? 'Someone';
	const { goal } = view.settings as SheepleSettings;
	const here = view.players.filter((p) => game.playing.includes(p.id));
	const sheep = (id: string) => (id === (game.marks ?? game).blackSheep ? ', Black Sheep' : '');
	const reader = game.tiebreak ? 'Tiebreaker' : `${who(game.shepherd)} is the shepherd`;
	const scores: Scene = {
		kind: 'list',
		kicker: `First to ${goal} wins`,
		title: 'The wool so far',
		rows: scoreRows(view, sheep)
	};

	switch (view.phase) {
		case 'answer':
			return [
				{
					kind: 'big',
					kicker: reader,
					title: game.question,
					rows: here.map((p) => {
						const locked = game.answering!.locked.includes(p.id);
						return {
							name: p.name,
							text: locked ? 'Locked in' : p.connected ? 'Thinking...' : 'Reconnecting...',
							mark: locked ? 'main' : undefined
						};
					})
				}
			];
		case 'match':
			return [
				{
					kind: 'list',
					kicker: game.question,
					title: `${who(view.hostId)} is matching the answers`,
					rows: game.board!.groups.map((g) => ({
						name: g.label,
						text: g.members.map((m) => who(m.player)).join(', ')
					}))
				}
			];
		case 'vote':
			return [
				{
					kind: 'list',
					kicker: game.question,
					title: game.voting!.paused ? 'Voting is paused. Talk it over!' : 'Are these the same?',
					rows: game.board!.matches.map((m) => ({
						name: `${m.from} and ${m.to}`,
						text: `${m.yes} yes, ${m.no} no`
					})),
					cols: 1
				}
			];
		case 'results': {
			const result = game.result!;
			const won = result.groups.find((g) => g.key === result.won);
			return [
				{
					kind: 'list',
					kicker: game.question,
					title: won ? `The flock says: ${won.label}` : 'No majority this round',
					rows: result.groups.map((g) => {
						const alone = !!result.loner && g.members[0].player === result.loner;
						return {
							name: `${g.label}: ${g.members.map((m) => who(m.player)).join(', ')}`,
							text: g === won ? '+1 wool each' : alone ? 'Black Sheep' : 'No wool',
							mark: g === won ? 'main' : alone ? 'white' : undefined
						};
					}),
					cols: result.groups.length > 6 ? 2 : 1
				},
				scores
			];
		}
		case 'live':
			return [
				{
					kind: 'big',
					kicker: game.tiebreak ? 'Tiebreaker' : `Round ${game.round}`,
					title: game.question,
					rows: ranked(view).map((p) => {
						const won = game.marks?.won.includes(p.id);
						return {
							name: p.name + sheep(p.id),
							text: `${p.score}${won ? ' +1' : ''}`,
							mark: won ? 'main' : undefined
						};
					})
				}
			];
		case 'tie': {
			const level = game.standing && 'tie' in game.standing ? game.standing.tie : [];
			return [
				{
					kind: 'big',
					kicker: `First to ${goal} wins, but...`,
					title: "It's a tie!",
					rows: scoreRows(view, sheep).filter((_, i) => level.includes(ranked(view)[i].id))
				}
			];
		}
		case 'over': {
			const { winner, rounds } = game.end!;
			return [
				{
					kind: 'big',
					kicker: `Game over after ${plural(rounds, 'round', 'rounds')}`,
					title: winner ? `${winner.name} wins!` : "It's a tie!",
					rows: scoreRows(view, sheep)
				}
			];
		}
		default:
			return [scores];
	}
}

function wolfScenes(view: RoomView, game: WolfView): Scene[] {
	const who = (id: string) => view.players.find((p) => p.id === id)?.name ?? game.names[id] ?? 'Someone';
	const names = (ids: string[]) => join(ids.map(who));
	const many = game.wolfCount > 1;
	const goal = wolfGoal(view.settings as WolfSettings);
	const here = game.playing.filter((id) => view.players.some((p) => p.id === id));
	const clueRound = `Clue round ${game.clueRound} of ${game.rounds} · ${wolfHelp(game.sees)}`;
	const done = (ids: string[], yes: string, no: string): TvRow[] =>
		here.map((id) => ({
			name: who(id),
			text: ids.includes(id) ? yes : no,
			mark: ids.includes(id) ? 'main' : undefined
		}));
	const clues = (): TvRow[] =>
		game.playing.map((id) => ({
			name: who(id),
			text: game.gone.includes(id) ? 'Left' : '',
			clues: game.clues[id]?.length ? game.clues[id] : game.gone.includes(id) ? [] : [null]
		}));

	switch (view.phase) {
		case 'word':
			return [
				{
					kind: 'big',
					kicker: `Round ${game.round} · ${wolfHelp(game.sees)}`,
					title: 'Look at your card, and keep it secret',
					rows: done(game.ready!, 'Ready', 'Looking...')
				}
			];
		case 'clue':
		case 'said':
			return [
				{
					kind: 'list',
					kicker: clueRound,
					title: game.speaker ? `${who(game.speaker)}'s turn` : `Round ${game.clueRound} is done`,
					rows: game.playing.map((id) => {
						const given = game.clues[id] ?? [];
						const speaking = id === game.speaker;
						return {
							name: who(id),
							text: speaking ? 'Thinking...' : game.gone.includes(id) ? 'Left' : given.length ? '' : 'Waiting',
							clues: given,
							mark: speaking ? 'main' : undefined
						};
					})
				}
			];
		case 'talk':
			return [
				{ kind: 'list', kicker: 'Talk it over', title: 'Whose clues sounded like guesses?', rows: clues() }
			];
		case 'vote':
			return [
				{
					kind: 'list',
					kicker: `${game.voting!.voted.length} of ${new Set([...here, ...game.voting!.voted]).size} votes in`,
					title: many ? `Who are the ${game.wolfCount} wolves?` : "Who's the wolf?",
					rows: clues()
						.map((row, i) => ({ ...row, id: game.playing[i] }))
						.filter(({ id }) => here.includes(id))
						.map(({ id, ...row }) =>
							game.voting!.voted.includes(id) ? { ...row, text: 'Voted', mark: 'main' as const } : row
						)
				}
			];
		case 'guess':
			return [
				{
					kind: 'big',
					kicker: 'One guess at the word',
					title: `The room caught ${names(game.guessing!.caught)}`,
					rows: clues()
				}
			];
		case 'check': {
			const { word, guesses, paused } = game.checking!;
			return [
				{
					kind: 'big',
					kicker: `The word was ${word}`,
					title: paused ? 'Voting is paused. Talk it over!' : 'Close enough to count?',
					rows: guesses.map((g) => ({
						name: `${who(g.id)} guessed "${g.text}"`,
						text: `${g.yes} yes, ${g.no} no`
					})),
					cols: 1
				}
			];
		}
		case 'spoken':
			return [
				{
					kind: 'big',
					kicker: clueRound,
					title: 'Say one clue out loud',
					rows: here.map((id, i) => ({ name: who(id), text: i ? '' : 'First', mark: i ? undefined : 'main' }))
				}
			];
		case 'point': {
			const { by, total, most } = game.counts!;
			const top = Math.max(...Object.values(by));
			return [
				{
					kind: 'list',
					kicker: `${total} of ${most} votes in`,
					title: many ? `Who are the ${game.wolfCount} wolves?` : "Who's the wolf?",
					rows: here.map((id) => ({
						name: who(id),
						text: String(by[id] ?? 0),
						mark: by[id] && by[id] === top ? 'main' : undefined
					}))
				}
			];
		}
		case 'over': {
			const { winners, rounds } = game.end!;
			return [
				{
					kind: 'big',
					kicker: `Game over after ${plural(rounds, 'round', 'rounds')}`,
					title: `${join(winners.map((w) => w.name))} ${winners.length > 1 ? 'win' : 'wins'}!`,
					rows: scoreRows(view)
				}
			];
		}
		default: {
			const { wolves, out, caught, right } = game.reveal!;
			const { result } = game;
			const live = view.settings.mode === 'live';
			const rows: TvRow[] = wolves.map((id) => {
				const guess = result?.guesses[id];
				return {
					name: who(id),
					text: !caught.includes(id)
						? 'Got away'
						: right.includes(id)
							? result?.close.includes(id)
								? `Caught, but "${guess}" was close enough`
								: 'Caught, but guessed the word'
							: guess
								? `Caught, and guessed "${guess}"`
								: 'Caught',
					mark: caught.includes(id) && !right.includes(id) ? undefined : 'white'
				};
			});
			for (const id of out)
				if (!wolves.includes(id)) rows.push({ name: who(id), text: 'Voted out, but innocent' });
			const reveal: Scene = {
				kind: 'big',
				kicker: result ? [`The word was ${result.word}`, ...toldLines(game, who)].join(' · ') : 'The wolf is out of the wool',
				title: `${names(wolves)} ${many ? 'were the wolves' : 'was the wolf'}!`,
				rows,
				cols: rows.length > 1 ? 2 : 1
			};
			if (!result || (live && !(view.settings as WolfSettings).keepScore)) return [reveal];
			const said: Scene[] = live
				? []
				: [{ kind: 'list', kicker: `The word was ${result.word}`, title: 'What everyone said', rows: clues() }];
			const points = scoreRows(view, (id) => (result.plus[id] ? ` (+${result.plus[id]})` : ''));
			return [
				reveal,
				...said,
				{ kind: 'list', kicker: `After ${plural(game.round, 'round', 'rounds')}${goal ? ` · First to ${goal} wins` : ''}`, title: 'The points so far', rows: points }
			];
		}
	}
}
