// Quick reactions: emoji that float up on every screen while people vote and when things are revealed.
import type { Phase, Submission } from './types.ts';

export const REACTIONS = [
	{ emoji: '😂', name: 'Laugh' },
	{ emoji: '😱', name: 'Shock' },
	{ emoji: '👀', name: 'Suspicious' },
	{ emoji: '👏', name: 'Clap' },
	{ emoji: '🐑', name: 'Sheep' },
	{ emoji: '🐺', name: 'Wolf' }
];
/** Each player can send this many of each on one screen. */
export const MOST_REACTIONS = 15;
const PHASES: Phase[] = ['match', 'vote', 'results', 'tie', 'over', 'guess', 'check', 'reveal', 'result', 'awards'];
export const canReact = (phase: Phase) => PHASES.includes(phase);

const itemOf = (i: number) => `react:${i}`;
const sum = (subs: Submission[], item: string) =>
	subs.reduce((n, s) => n + (s.item === item ? Number(s.value) : 0), 0);

/** How many of each have been sent on this screen, or null where nobody can. */
export const reactionsView = (phase: Phase, subs: Submission[]) =>
	canReact(phase) ? REACTIONS.map((_, i) => sum(subs, itemOf(i))) : null;
/** Sent in bursts and only for fun, so these don't count as a change to the room. */
export const isReaction = (item: string) => item.startsWith('react:') || item === 'baa';

export function readReaction(phase: Phase, subs: Submission[], player: string, which: unknown) {
	if (!canReact(phase) || !Number.isInteger(which) || !REACTIONS[which as number]) return null;
	const item = itemOf(which as number);
	const sent = sum(subs.filter((s) => s.player === player), item);
	return sent < MOST_REACTIONS ? { item, value: sent + 1 } : null;
}
