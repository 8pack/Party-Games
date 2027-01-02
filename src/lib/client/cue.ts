// Sound and vibration. Both are off until someone turns them on, and only for their own device.
import type { GameId } from '#lib/game/settings.ts';
import type { RoomView, WolfView } from '#lib/game/types.ts';
import { preference } from './device.ts';
import { loadSounds, perform } from './sounds.ts';

/** Nothing here may give a secret away: in one room, everyone can hear every phone. */
export type Cue =
	| 'turn'
	| 'start'
	| 'end'
	| 'hurry'
	| 'baa'
	| 'win' // Sheeple is over
	| 'caught' // a wolf, who still has a guess
	| 'sheepWin'
	| 'away' // no wolf was caught
	| 'wolfWins'; // by guessing the word, or by most of them getting away

/** Who came out on top, once the room knows who the wolves are. */
function outcome({ reveal, redemption, result }: WolfView): Cue {
	const { wolves, caught, right, voted } = reveal!;
	if (!voted) return 'end';
	if (!caught.length) return 'away';
	if (caught.length && redemption && !result) return 'caught';
	// With several wolves, most of them have to get away or guess the word.
	const beaten = caught.filter((id) => !right.includes(id)).length;
	return beaten * 2 >= wolves.length ? 'sheepWin' : 'wolfWins';
}

/** What should be heard when the room changes from one view to the next, if anything. */
export function cueFor(before: RoomView | null, view: RoomView): Cue | null {
	if (!before) return null;
	const { you, phase } = view;
	if (before.phaseId === view.phaseId) {
		// In Wolf everyone hears it, whoever it is for.
		if (view.wolf) return (view.wolf.baas ?? 0) > (before.wolf?.baas ?? 0) ? 'baa' : null;
		const now = view.sheeple?.answering;
		const nudged = !!now && now.baas > (before.sheeple?.answering?.baas ?? 0);
		return nudged && !!you && view.sheeple!.playing.includes(you) && !now.locked.includes(you)
			? 'baa'
			: null;
	}
	if (phase === 'awards') return 'win';
	if (before.phase === 'awards') return null; // back to a screen they have already heard
	if (phase === 'clue') return you && view.wolf!.speaker === you ? 'turn' : null;
	if (['answer', 'live', 'word', 'spoken', 'talk', 'vote', 'check', 'point'].includes(phase)) return 'start';
	if (phase === 'over') return 'win';
	if (phase === 'guess') return 'caught';
	if (phase === 'reveal') return outcome(view.wolf!);
	if (phase === 'result') {
		// In person, this may have been heard already, when the wolves were shown.
		const heard = before.phase === 'reveal' && outcome(before.wolf!) !== 'caught';
		return heard ? 'start' : outcome(view.wolf!);
	}
	if (phase === 'results' || phase === 'tie') return 'end';
	return null;
}

let audio: AudioContext | undefined;
/** Browsers only allow sound after a tap, so this runs on each one until it works. */
export function wakeSound() {
	if (!preference('sound')) return;
	try {
		audio ??= new AudioContext();
		void loadSounds(audio);
		if (audio.state !== 'running') void audio.resume().catch(() => {});
	} catch {
		// no sound on this device
	}
}

let game: GameId = 'sheeple';
/** Sheep or wolves: says which game's sounds to play from now on. */
export const soundsFor = (now: GameId) => void (game = now);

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
	perform(audio, game, cue);
}
