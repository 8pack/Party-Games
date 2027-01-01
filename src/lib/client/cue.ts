// Sound and vibration. Both are off until someone turns them on, and only for their own device.
import type { RoomView } from '#lib/game/types.ts';
import { preference } from './device.ts';

/** Nothing here may give a secret away: in one room, everyone can hear every phone. */
export type Cue = 'turn' | 'start' | 'end' | 'hurry' | 'baa';

/** What should be heard when the room changes from one view to the next, if anything. */
export function cueFor(before: RoomView | null, view: RoomView): Cue | null {
	if (!before) return null;
	const { you, phase } = view;
	if (before.phaseId === view.phaseId) {
		const now = view.sheeple?.answering;
		const nudged = !!now && now.baas > (before.sheeple?.answering?.baas ?? 0);
		return nudged && !!you && view.sheeple!.playing.includes(you) && !now.locked.includes(you)
			? 'baa'
			: null;
	}
	if (phase === 'clue') return you && view.wolf!.speaker === you ? 'turn' : null;
	if (['answer', 'live', 'word', 'spoken', 'talk', 'vote', 'check', 'point'].includes(phase)) return 'start';
	if (['results', 'tie', 'over', 'guess', 'reveal', 'result'].includes(phase)) return 'end';
	return null;
}

/** Notes to play: pitch in Hz, then when each starts, in seconds. */
const NOTES: Record<Cue, [number, number][]> = {
	turn: [[440, 0], [660, 0.14]],
	start: [[523, 0]],
	end: [[523, 0], [659, 0.12], [784, 0.24]],
	hurry: [[880, 0], [880, 0.2]],
	baa: [[233, 0], [208, 0.12], [220, 0.24]]
};

let audio: AudioContext | undefined;
/** Browsers only allow sound after a tap, so this runs on each one until it works. */
export function wakeSound() {
	if (!preference('sound')) return;
	try {
		audio ??= new AudioContext();
		if (audio.state !== 'running') void audio.resume().catch(() => {});
	} catch {
		// no sound on this device
	}
}

export function play(cue: Cue) {
	try {
		// Missing on iPhones, so it is only ever an extra.
		if (preference('buzz') && cue !== 'start') navigator.vibrate?.([80, 60, 80]);
	} catch {
		// never mind
	}
	if (!preference('sound')) return;
	wakeSound();
	if (audio?.state !== 'running') return;
	for (const [pitch, at] of NOTES[cue]) {
		const from = audio.currentTime + at;
		const note = audio.createOscillator();
		const volume = audio.createGain();
		note.type = cue === 'baa' ? 'sawtooth' : 'triangle';
		note.frequency.value = pitch;
		volume.gain.setValueAtTime(cue === 'baa' ? 0.08 : 0.15, from);
		volume.gain.exponentialRampToValueAtTime(0.001, from + 0.35);
		note.connect(volume).connect(audio.destination);
		note.start(from);
		note.stop(from + 0.36);
	}
}
