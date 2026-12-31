// Small things this device remembers. Storage can be blocked, so nothing here may throw.
import { COLOURS } from '#lib/game/names.ts';

function read(store: () => Storage, key: string): string | null {
	try {
		return store().getItem(key);
	} catch {
		return null;
	}
}
function write(store: () => Storage, key: string, value: string) {
	try {
		store().setItem(key, value);
	} catch {
		// remembering is only a convenience
	}
}
const local = () => localStorage;
const session = () => sessionStorage;

export function lastPlayer(): { name: string; colour: number } {
	const colour = Number(read(local, 'party-colour') ?? NaN);
	return {
		name: read(local, 'party-name') ?? '',
		colour: COLOURS[colour] ? colour : Math.floor(Math.random() * COLOURS.length)
	};
}
export function rememberPlayer(name: string, colour: number) {
	write(local, 'party-name', name);
	write(local, 'party-colour', String(colour));
}

// Which seat this tab had, so that losing it can be explained after a refresh.
export const lastSeat = (code: string) => read(session, `party-seat-${code}`);
export const rememberSeat = (code: string, seat: string) =>
	write(session, `party-seat-${code}`, seat);
export function forgetSeat(code: string) {
	try {
		sessionStorage.removeItem(`party-seat-${code}`);
	} catch {
		// nothing to forget
	}
}

export const hostChangeSeen = (code: string) => Number(read(session, `party-host-${code}`) ?? 0);
export const sawHostChange = (code: string, n: number) =>
	write(session, `party-host-${code}`, String(n));

// Wolf notes never leave this device. One word's notes are kept, so a refresh doesn't lose them.
export function readNotes(code: string, deal: number): string {
	const [room, n, ...text] = (read(session, 'party-notes') ?? '').split(':');
	return room === code && Number(n) === deal ? text.join(':') : '';
}
export const saveNotes = (code: string, deal: number, text: string) =>
	write(session, 'party-notes', `${code}:${deal}:${text}`);

export const preference = (name: 'sound' | 'buzz') => read(local, `party-${name}`) === 'on';
export const setPreference = (name: 'sound' | 'buzz', on: boolean) =>
	write(local, `party-${name}`, on ? 'on' : 'off');

// How to install, shown once to iPhones and iPads in the browser. Others offer it themselves.
export function needsInstallTip(): boolean {
	const apple =
		/iPhone|iPad|iPod/.test(navigator.userAgent) ||
		(navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);
	const installed = matchMedia('(display-mode: standalone)').matches;
	return apple && !installed && read(local, 'party-install') !== 'seen';
}
export const sawInstallTip = () => write(local, 'party-install', 'seen');

export const matchMode = () => (read(local, 'party-match') === 'tap' ? 'tap' : 'drag');
export const setMatchMode = (mode: 'tap' | 'drag') => write(local, 'party-match', mode);
