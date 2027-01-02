import { CHAT_MAX, cleanText } from './names.ts';
import type { ChatLine, Submission } from './types.ts';

/** Checks a message someone wants to send. */
export function readMessage(text: unknown): { item: 'say'; value: string } | { error: string } {
	const clean = cleanText(text, CHAT_MAX);
	return clean ? { item: 'say', value: clean } : { error: `Messages can have up to ${CHAT_MAX} characters.` };
}
/** Messages come in with the submissions, as `say:` and a number. */
export const messagesIn = (subs: Submission[]): ChatLine[] =>
	subs
		.filter((s) => s.item.startsWith('say:'))
		.map((s) => ({ id: s.item, player: s.player, text: String(s.value) }));
