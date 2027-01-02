import { describe, expect, it } from 'vitest';
import { guideFor } from './guide.ts';
import { defaultSheeple, defaultWolf, SEES } from './settings.ts';

const words = (...args: Parameters<typeof guideFor>) => JSON.stringify(guideFor(...args));

describe('the guide in the lobby', () => {
	it('follows the Sheeple settings', () => {
		expect(words('sheeple', { ...defaultSheeple(), goal: 12 })).toMatch(/First to 12 wool wins.*/);
		expect(words('sheeple', defaultSheeple())).toMatch('Same or different?');
		const live = words('sheeple', { ...defaultSheeple(), mode: 'live' });
		expect(live).toMatch('on paper');
		expect(live).not.toMatch('Same or different?');
	});
	it('follows the Wolf settings', () => {
		const s = defaultWolf();
		expect(words('wolf', s)).toMatch('One last guess');
		expect(words('wolf', { ...s, redemption: false })).not.toMatch('guess at the word');
		expect(words('wolf', { ...s, wolves: 3 })).toMatch('except the 3 wolves');
		expect(words('wolf', { ...s, talkTime: 0 })).not.toMatch('Talk it over');
		expect(words('wolf', { ...s, mode: 'live' })).toMatch('vote out loud');
		expect(words('wolf', { ...s, mode: 'live', keepScore: false })).not.toMatch('"Points"');
		expect(words('wolf', s)).toMatch('First to 8 points wins');
		expect(words('wolf', { ...s, goal: 0 })).not.toMatch('points wins');
		expect(words('wolf', s)).toMatch('Baa at them');
		expect(words('wolf', { ...s, mode: 'live' })).not.toMatch('Baa');
		expect(words('wolf', { ...s, goal: 0 })).toMatch('until the host ends the game');
		expect(new Set(SEES.map((sees) => words('wolf', { ...s, sees }))).size).toBe(4);
	});
});
