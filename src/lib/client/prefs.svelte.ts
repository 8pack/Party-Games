// Sound and vibration on this device. Every screen that shows them stays in step.
import { preference, setPreference } from './device.ts';

export const prefs = $state({ sound: false, buzz: false });

/** Storage can only be read in the browser, so call this once a page is there. */
export function readPrefs() {
	prefs.sound = preference('sound');
	prefs.buzz = preference('buzz');
}
export function setPref(name: 'sound' | 'buzz', on: boolean) {
	prefs[name] = on;
	setPreference(name, on);
}
