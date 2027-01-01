export const NAME_MAX = 16;
/** Players are saved with a place in this list, so only ever add to the end. Dark text must be readable on each. */
export const COLOURS = [
	{ name: 'Yellow', hex: '#FFC93C' },
	{ name: 'Green', hex: '#A8DDB5' },
	{ name: 'Blue', hex: '#B9D0FF' },
	{ name: 'Peach', hex: '#FFB9A3' },
	{ name: 'Purple', hex: '#E3C4F5' },
	{ name: 'Teal', hex: '#9FE3E3' },
	{ name: 'Magenta', hex: '#FF28FF' },
	{ name: 'Grass', hex: '#3CA500' },
	{ name: 'Ocean', hex: '#0096F0' },
	{ name: 'Neon green', hex: '#1EFF1E' },
	{ name: 'Red orange', hex: '#FF5A00' },
	{ name: 'Plum', hex: '#C378B4' },
	{ name: 'Sage', hex: '#78A596' },
	{ name: 'Candy pink', hex: '#FF87FF' },
	{ name: 'Mustard', hex: '#C39600' },
	{ name: 'Cream', hex: '#FFFFC3' },
	{ name: 'Lemon', hex: '#E1FF00' },
	{ name: 'Lime', hex: '#96D22D' },
	{ name: 'Raspberry', hex: '#FF4B87' },
	{ name: 'Sky', hex: '#2DC3F0' },
	{ name: 'Violet', hex: '#A578FF' },
	{ name: 'Spring green', hex: '#00FFB4' },
	{ name: 'Clay', hex: '#D29687' },
	{ name: 'Lavender', hex: '#A5A5E1' },
	{ name: 'Emerald', hex: '#00D296' },
	{ name: 'Rose', hex: '#FF87B4' },
	{ name: 'Orange', hex: '#FF962D' },
	{ name: 'Hot pink', hex: '#F05AD2' },
	{ name: 'Moss', hex: '#87B45A' },
	{ name: 'White', hex: '#F0F0FF' },
	{ name: 'Mint', hex: '#B4FFB4' },
	{ name: 'Khaki', hex: '#C3C369' },
	{ name: 'Bright green', hex: '#00D200' },
	{ name: 'Aqua', hex: '#00FFFF' },
	{ name: 'Jade', hex: '#00A578' },
	{ name: 'Orchid', hex: '#D25AFF' },
	{ name: 'Lagoon', hex: '#0FA5C3' },
	{ name: 'Grey', hex: '#B4B4B4' },
	{ name: 'Apple', hex: '#A5F069' },
	{ name: 'Turquoise', hex: '#2DE1D2' }
];
/** This colour if nobody has it, or else a free one at random. */
export function freeColour(taken: number[], wanted = -1): number {
	if (COLOURS[wanted] && !taken.includes(wanted)) return wanted;
	const free = COLOURS.map((_, i) => i).filter((i) => !taken.includes(i));
	return free[Math.floor(Math.random() * free.length)] ?? 0;
}
export const colourTaken = (colour: number) =>
	`Someone already has ${COLOURS[colour].name}. Check your colour, then try again.`;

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
