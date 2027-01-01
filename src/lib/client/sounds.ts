// Sheep and wolves, made from scratch in the browser, so there are no sound files to load.
import type { GameId } from '../game/settings.ts';
import type { Cue } from './cue.ts';

type Out = { audio: BaseAudioContext; to: AudioNode };
/** Points on a curve: how far through the sound (0 to 1), then the value. */
type Curve = [number, number][];

function follow(param: AudioParam, curve: Curve, at: number, length: number) {
	param.setValueAtTime(curve[0][1], at);
	for (const [part, value] of curve.slice(1)) param.linearRampToValueAtTime(value, at + part * length);
}
function tone({ audio }: Out, type: OscillatorType, pitch: Curve, at: number, length: number) {
	const note = audio.createOscillator();
	note.type = type;
	follow(note.frequency, pitch, at, length);
	note.start(at);
	note.stop(at + length + 0.05);
	return note;
}
function loudness({ audio }: Out, curve: Curve, at: number, length: number) {
	const gain = audio.createGain();
	gain.gain.value = 0;
	follow(gain.gain, curve, at, length);
	return gain;
}
/** Makes a pitch or a volume shake. */
function shake(out: Out, param: AudioParam, speed: number, depth: number, at: number, length: number) {
	const amount = out.audio.createGain();
	amount.gain.value = depth;
	tone(out, 'sine', [[0, speed]], at, length).connect(amount).connect(param);
}
function filter({ audio }: Out, type: BiquadFilterType, pitch: number, q: number) {
	const f = audio.createBiquadFilter();
	f.type = type;
	f.frequency.value = pitch;
	f.Q.value = q;
	return f;
}
function breath({ audio }: Out, at: number, length: number) {
	const size = Math.ceil(audio.sampleRate * length);
	const data = audio.createBuffer(1, size, audio.sampleRate);
	const samples = data.getChannelData(0);
	for (let i = 0; i < size; i++) samples[i] = Math.random() * 2 - 1;
	const source = audio.createBufferSource();
	source.buffer = data;
	source.start(at);
	return source;
}

// ---- Sheep ----

type Mood = 'plain' | 'happy' | 'sad';
const BLEATS: Record<Mood, Curve> = {
	plain: [[0, 0.82], [0.15, 1], [0.6, 0.97], [1, 0.8]],
	happy: [[0, 0.85], [0.2, 1.05], [0.7, 1.12], [1, 1.02]],
	sad: [[0, 0.95], [0.2, 1], [0.6, 0.82], [1, 0.58]]
};
/** "Baaa": a buzzy voice that wobbles, through a mouth that starts closed and opens wide. */
function baa(out: Out, at: number, pitch: number, length: number, volume = 1, mood: Mood = 'plain') {
	const voice = tone(out, 'sawtooth', BLEATS[mood].map(([t, v]) => [t, v * pitch]), at, length);
	shake(out, voice.frequency, 9, pitch * 0.045, at, length);
	const mouth = filter(out, 'lowpass', 350, 0.7);
	follow(mouth.frequency, [[0, 350], [Math.min(0.3, 0.07 / length), 500], [Math.min(0.5, 0.15 / length), 4200], [0.8, 3600], [1, 1500]], at, length);
	const wobble = out.audio.createGain();
	wobble.gain.value = 0.68;
	shake(out, wobble.gain, 9, 0.32, at, length);
	const body = loudness(out, [[0, 0], [0.06, 0.6], [0.2, 1], [0.7, 0.8], [1, 0]].map(([t, v]) => [t, v * volume]), at, length);
	voice.connect(mouth);
	// The shape of an open "aaa". Smaller sheep have smaller, higher mouths.
	const size = pitch > 300 ? 1.2 : 1;
	for (const [centre, q, amount] of [[760, 4, 1], [1350, 6, 0.75], [2600, 8, 0.4]]) {
		const shape = filter(out, 'bandpass', centre * size, q);
		const gain = out.audio.createGain();
		gain.gain.value = amount * 1.5;
		mouth.connect(shape).connect(gain).connect(wobble);
	}
	wobble.connect(body).connect(out.to);
}
/** The bell around a sheep's neck. */
function bell(out: Out, at: number, volume = 1) {
	for (const [pitch, amount, length] of [[587, 0.3, 0.5], [893, 0.22, 0.4], [1384, 0.14, 0.28], [2210, 0.08, 0.16]]) {
		const ring = loudness(out, [[0, 0], [0.01, amount * volume], [0.3, amount * volume * 0.35], [1, 0]], at, length);
		tone(out, 'sine', [[0, pitch]], at, length).connect(ring).connect(out.to);
	}
}

// ---- Wolves ----

const HOWLS: Record<Mood, Curve> = {
	plain: [[0, 0.58], [0.22, 1], [0.7, 0.98], [1, 0.72]],
	happy: [[0, 0.5], [0.18, 0.95], [0.3, 1.12], [0.8, 1.1], [1, 0.85]],
	sad: [[0, 0.8], [0.15, 0.9], [0.5, 0.72], [1, 0.42]]
};
/** "Awooo": a smooth voice that slides up, holds and falls away, with an echo across the valley. */
function howl(out: Out, at: number, pitch: number, length: number, volume = 1, mood: Mood = 'plain') {
	const body = loudness(out, [[0, 0], [0.12, 0.5], [0.3, 0.8], [0.7, 0.7], [1, 0]].map(([t, v]) => [t, v * volume]), at, length);
	for (const [times, type, amount] of [[1, 'triangle', 0.75], [2, 'sine', 0.3], [3, 'sine', 0.12]] as const) {
		const voice = tone(out, type, HOWLS[mood].map(([t, v]) => [t, v * pitch * times]), at, length);
		shake(out, voice.frequency, 5.5, pitch * times * 0.014, at, length);
		const gain = out.audio.createGain();
		gain.gain.value = amount;
		voice.connect(gain).connect(body);
	}
	const air = out.audio.createGain();
	air.gain.value = 0.05;
	breath(out, at, length).connect(filter(out, 'bandpass', pitch * 2, 2)).connect(air).connect(body);
	body.connect(out.to);
	for (const [late, amount] of [[0.19, 0.28], [0.37, 0.13]]) {
		const wait = out.audio.createDelay(1);
		wait.delayTime.value = late;
		const gain = out.audio.createGain();
		gain.gain.value = amount;
		body.connect(wait).connect(gain).connect(out.to);
	}
}
/** "Arf!": a short, clear yap that jumps up and drops, then a soft huff as the mouth closes. */
function yap(out: Out, at: number, volume = 1, pitch = 690) {
	const length = 0.15;
	const body = loudness(out, [[0, 0], [0.12, volume], [0.5, volume * 0.8], [1, 0]], at, length);
	const mouth = filter(out, 'lowpass', 1200, 0.8);
	follow(mouth.frequency, [[0, 900], [0.3, 3200], [1, 1000]], at, length);
	const jump: Curve = [[0, 0.62], [0.25, 1.08], [0.6, 1], [1, 0.7]];
	for (const [times, type, amount] of [[1, 'triangle', 0.9], [1, 'sawtooth', 0.22], [0.5, 'sawtooth', 0.16]] as const) {
		const gain = out.audio.createGain();
		gain.gain.value = amount;
		tone(out, type, jump.map(([t, v]) => [t, v * pitch * times]), at, length).connect(gain).connect(mouth);
	}
	const rasp = out.audio.createGain();
	rasp.gain.value = 0.3;
	breath(out, at, length).connect(filter(out, 'bandpass', 1500, 0.8)).connect(rasp).connect(mouth);
	mouth.connect(body).connect(out.to);

	const [after, rest] = [at + length * 0.8, 0.3];
	const huff = loudness(out, [[0, 0], [0.15, volume * 0.16], [0.6, volume * 0.1], [1, 0]], after, rest);
	tone(out, 'triangle', [[0, pitch * 0.72], [1, pitch * 0.58]], after, rest).connect(huff);
	breath(out, after, rest).connect(filter(out, 'bandpass', 1100, 1)).connect(huff);
	huff.connect(out.to);
}
function bark(out: Out, at: number, volume = 1) {
	const length = 0.17;
	const body = loudness(out, [[0, 0], [0.08, volume], [0.4, volume * 0.6], [1, 0]], at, length);
	const throat = filter(out, 'lowpass', 1900, 1);
	tone(out, 'sawtooth', [[0, 210], [0.2, 330], [1, 130]], at, length).connect(throat);
	const air = out.audio.createGain();
	air.gain.value = 0.5;
	breath(out, at, length).connect(filter(out, 'bandpass', 900, 1)).connect(air).connect(throat);
	throat.connect(body).connect(out.to);
}
function growl(out: Out, at: number, length: number, volume = 1) {
	const body = loudness(out, [[0, 0], [0.25, 0.8], [0.75, 1], [1, 0]].map(([t, v]) => [t, v * volume]), at, length);
	// High enough for a phone's small speaker.
	const throat = filter(out, 'lowpass', 1300, 1);
	const rattle = out.audio.createGain();
	rattle.gain.value = 0.55;
	shake(out, rattle.gain, 27, 0.45, at, length);
	tone(out, 'sawtooth', [[0, 88], [0.7, 112], [1, 92]], at, length).connect(throat);
	const air = out.audio.createGain();
	air.gain.value = 0.35;
	breath(out, at, length).connect(filter(out, 'bandpass', 600, 1)).connect(air).connect(throat);
	throat.connect(rattle).connect(body).connect(out.to);
}
/** A beaten wolf: one yap, then a small whine that sinks away. */
function tamed(out: Out, at: number, volume = 1) {
	yap(out, at, volume);
	const [from, length] = [at + 0.42, 0.5];
	const body = loudness(out, [[0, 0], [0.2, 0.4 * volume], [0.6, 0.3 * volume], [1, 0]], from, length);
	const voice = tone(out, 'triangle', [[0, 640], [0.25, 760], [1, 430]], from, length);
	shake(out, voice.frequency, 11, 14, from, length);
	voice.connect(body).connect(out.to);
}

// ---- What is heard when ----

type Sound = (out: Out, at: number) => void;
const flock: Sound = (out, at) => {
	bell(out, at, 0.7);
	baa(out, at, 230, 0.7, 0.7, 'happy');
	baa(out, at + 0.22, 390, 0.5, 0.55, 'happy');
	baa(out, at + 0.5, 290, 0.8, 0.6, 'happy');
	baa(out, at + 0.85, 430, 0.6, 0.55, 'happy');
	bell(out, at + 1, 0.7);
};
const call: Sound = (out, at) => howl(out, at, 560, 1.1, 0.8);

const SOUNDS: Record<GameId, Partial<Record<Cue, Sound>>> = {
	sheeple: {
		start: (out, at) => {
			bell(out, at);
			bell(out, at + 0.16, 0.6);
			baa(out, at + 0.3, 380, 0.4, 0.5);
		},
		baa: (out, at) => baa(out, at, 215, 1.25, 1),
		hurry: (out, at) => {
			baa(out, at, 410, 0.24, 0.8);
			baa(out, at + 0.3, 450, 0.24, 0.8);
		},
		end: (out, at) => {
			baa(out, at, 240, 0.6, 0.8);
			baa(out, at + 0.55, 370, 0.5, 0.7);
		},
		win: flock
	},
	wolf: {
		turn: call,
		start: (out, at) => bark(out, at, 0.6),
		hurry: (out, at) => growl(out, at, 0.9, 1),
		end: call,
		caught: (out, at) => {
			bark(out, at, 0.8);
			bark(out, at + 0.24, 0.8);
			baa(out, at + 0.5, 390, 0.4, 0.6, 'happy');
		},
		// The flock cheers over a beaten wolf.
		sheepWin: (out, at) => {
			tamed(out, at);
			flock(out, at + 0.95);
		},
		// The wolves howl, and the flock is sorry.
		wolfWins: (out, at) => {
			howl(out, at, 560, 1.5, 0.8, 'happy');
			howl(out, at + 0.4, 700, 1.3, 0.45, 'happy');
			baa(out, at + 1.9, 250, 0.7, 0.6, 'sad');
			baa(out, at + 2.45, 370, 0.7, 0.5, 'sad');
		}
	}
};

export function perform(audio: BaseAudioContext, game: GameId, cue: Cue, at = audio.currentTime + 0.02) {
	const master = audio.createGain();
	master.gain.value = 0.5;
	// Evens out moments when several animals call at once.
	const level = audio.createDynamicsCompressor();
	master.connect(level).connect(audio.destination);
	SOUNDS[game][cue]?.({ audio, to: master }, at);
}
