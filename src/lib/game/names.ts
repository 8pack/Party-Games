export const NAME_MAX = 16;
export const COLOURS = [
	{ name: 'Yellow', hex: '#FFC93C' },
	{ name: 'Green', hex: '#A8DDB5' },
	{ name: 'Blue', hex: '#B9D0FF' },
	{ name: 'Peach', hex: '#FFB9A3' },
	{ name: 'Purple', hex: '#E3C4F5' },
	{ name: 'Teal', hex: '#9FE3E3' }
];

// No vowels, so a code can't spell anything.
export const CODE_LETTERS = 'BCDFGHJKLMNPQRSTVWXZ';
export const isCode = (code: string) =>
	code.length === 4 && [...code].every((c) => CODE_LETTERS.includes(c));

export const ANSWER_MAX = 40;
export const CHAT_MAX = 200;

/** Tidy text, or null if it is empty or too long. */
export function cleanText(value: unknown, max: number): string | null {
	if (typeof value !== 'string') return null;
	const text = value
		.normalize('NFC')
		.replace(/[\p{Cc}\p{Cf}]/gu, (c) => (c === '\u200d' ? c : ' '))
		.replace(/\s+/g, ' ')
		.trim();
	return text && text.replaceAll('\u200d', '') && text.length <= max ? text : null;
}
export const cleanName = (value: unknown) => cleanText(value, NAME_MAX);

export const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
export const firstLetter = (name: string) => ([...name][0] ?? '?').toUpperCase();
