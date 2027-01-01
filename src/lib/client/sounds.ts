// Sheep and wolves, made from scratch in the browser. Only the page turn and the wolf's laugh are recordings.
import pageUrl from '../assets/next-page.mp3?url';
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

/** A long "awooo": how high it is (1 is its own pitch) and how open its mouth is (0 to 1). */
const LONE: { pitch: Curve; mouth: Curve } = {
	pitch: [[0, 0.62], [0.06, 0.7], [0.2, 0.98], [0.34, 1.03], [0.6, 1], [0.8, 0.95], [1, 0.68]],
	mouth: [[0, 0.15], [0.2, 0.9], [0.45, 0.6], [0.8, 0.35], [1, 0]]
};
function valueAt(curve: Curve, t: number) {
	const next = curve.findIndex(([part]) => part >= t);
	if (next < 1) return curve[0][1];
	const [[a, from], [b, to]] = [curve[next - 1], curve[next]];
	return from + ((to - from) * (t - a)) / (b - a);
}
/** A throat is never quite steady. An even wobble would sound like a ghost, so this one wanders. */
function wander(curve: Curve, length: number, amount: number): Curve {
	const steps = Math.ceil(length / 0.05);
	let off = 0;
	return Array.from({ length: steps + 1 }, (_, i) => {
		off = off * 0.75 + (Math.random() * 2 - 1) * amount;
		return [i / steps, valueAt(curve, i / steps) * (1 + off)];
	});
}
function howl(out: Out, at: number, pitch: number, length: number, volume = 1) {
	const { pitch: rise, mouth } = LONE;
	const body = loudness(out, [[0, 0], [0.05, 0.3], [0.2, 0.85], [0.5, 1], [0.8, 0.7], [1, 0]].map(([t, v]) => [t, v * volume]), at, length);
	const voice = out.audio.createOscillator();
	// Mostly one clear note, with enough above it to come from a chest.
	const parts = new Float32Array([0, 1, 0.62, 0.34, 0.2, 0.1, 0.07, 0.04, 0.02]);
	voice.setPeriodicWave(out.audio.createPeriodicWave(new Float32Array(parts.length), parts));
	const path = wander(rise, length, 0.006);
	follow(voice.frequency, path.map(([t, v]) => [t, v * pitch]), at, length);
	voice.start(at);
	voice.stop(at + length + 0.05);
	// The mouth opens from "a" and closes to "ooo".
	const lips = filter(out, 'lowpass', 600, 0.6);
	follow(lips.frequency, mouth.map(([t, v]) => [t, pitch * 1.3 + v * 1900]), at, length);
	const chest = filter(out, 'peaking', 480, 1.2);
	chest.gain.value = 5;
	voice.connect(lips).connect(chest);
	// Air, always near the note itself.
	const air = filter(out, 'bandpass', pitch, 3);
	follow(air.frequency, path.map(([t, v]) => [t, v * pitch * 2]), at, length);
	const amount = out.audio.createGain();
	amount.gain.value = 0.22;
	breath(out, at, length).connect(air).connect(amount).connect(chest);
	// A little roughness as it starts.
	const rough = out.audio.createGain();
	follow(rough.gain, [[0, 0.7], [0.15, 0.85], [0.3, 1], [1, 1]], at, length);
	const rattle = out.audio.createGain();
	follow(rattle.gain, [[0, 0.3], [0.15, 0.12], [0.3, 0], [1, 0]], at, length);
	tone(out, 'sine', [[0, 34]], at, length).connect(rattle).connect(rough.gain);
	chest.connect(rough).connect(body);
	const level = out.audio.createGain();
	level.gain.value = 0.36;
	body.connect(level).connect(out.to);
	echo(out, level);
}
/** The sound coming back from the hills. */
function echo({ audio, to }: Out, from: AudioNode) {
	const length = 1.3;
	const size = Math.ceil(audio.sampleRate * length);
	const hills = audio.createBuffer(1, size, audio.sampleRate);
	const samples = hills.getChannelData(0);
	let last = 0;
	for (let i = 0; i < size; i++) {
		const t = i / audio.sampleRate;
		// Starts a moment late, fades out, and loses its high notes on the way.
		last += (Math.random() * 2 - 1 - last) * 0.35;
		samples[i] = t < 0.06 ? 0 : last * Math.exp(-t * 4);
	}
	const far = audio.createConvolver();
	far.buffer = hills;
	const gain = audio.createGain();
	gain.gain.value = 0.5;
	from.connect(far).connect(gain).connect(to);
}
/** A tame wolf's "yip-ooh": one clear note that slides down, then hangs on softly. */
function yap(out: Out, at: number, volume = 1) {
	const length = 0.56;
	const slide: Curve = [[0, 820], [0.07, 750], [0.16, 715], [0.25, 620], [0.34, 540], [0.45, 465], [0.6, 442], [1, 425]];
	// Nearly a whistle. The notes above it only come through as the mouth closes.
	const notes: [number, Curve][] = [
		[1, [[0, 0], [0.06, 0.85], [0.15, 1], [0.19, 0.62], [0.28, 0.16], [0.36, 0.11], [0.45, 0.06], [0.84, 0.065], [1, 0]]],
		[2, [[0, 0], [0.06, 0.06], [0.2, 0.07], [0.28, 0.09], [0.36, 0.04], [0.5, 0.012], [0.84, 0.016], [1, 0]]],
		[3, [[0, 0], [0.06, 0.03], [0.2, 0.13], [0.28, 0.07], [0.4, 0.02], [1, 0]]]
	];
	for (const [times, loud] of notes) {
		const body = loudness(out, loud.map(([t, v]) => [t, v * volume]), at, length);
		const voice = tone(out, 'sine', slide.map(([t, v]) => [t, v * times]), at, length);
		voice.connect(body).connect(out.to);
	}
}
/** A clock running out: quick ticks, each a little louder, on a tick and a lower tock. */
function ticking(out: Out, at: number, count: number) {
	for (let i = 0; i < count; i++) {
		const from = at + i * 0.22;
		const volume = 0.45 + (0.55 * i) / (count - 1);
		const low = i % 2 ? 0.82 : 1;
		for (const [pitch, q, amount, length] of [[4850, 5, 1.6, 0.035], [1850, 6, 1.5, 0.045], [7700, 4, 0.7, 0.02]]) {
			const click = loudness(out, [[0, 0], [0.04, amount * volume], [0.35, amount * volume * 0.25], [1, 0]], from, length);
			breath(out, from, length).connect(filter(out, 'bandpass', pitch * low, q)).connect(click).connect(out.to);
		}
		const body = loudness(out, [[0, 0], [0.05, 0.3 * volume], [1, 0]], from, 0.03);
		tone(out, 'sine', [[0, 1850 * low], [1, 1500 * low]], from, 0.03).connect(body).connect(out.to);
	}
}
// ---- Recordings ----

/** The wolf's laugh, if there is a file here. Without one, it laughs the way evilLaugh does. */
const laughUrl: string | undefined = Object.values(
	import.meta.glob<string>('../assets/wolf-laugh.mp3', { query: '?url', import: 'default', eager: true })
)[0];
const loaded = new Map<string, Promise<AudioBuffer | null>>();
function load(audio: BaseAudioContext, url: string) {
	let clip = loaded.get(url);
	if (!clip) {
		clip = fetch(url)
			.then((reply) => reply.arrayBuffer())
			.then((data) => audio.decodeAudioData(data))
			.catch(() => {
				loaded.delete(url); // another go next time
				return null;
			});
		loaded.set(url, clip);
	}
	return clip;
}
export const loadSounds = (audio: BaseAudioContext) =>
	Promise.all([pageUrl, laughUrl].map((url) => url && load(audio, url)));

/** Plays a recording, or just its first few seconds. Gives back how long it lasts, or 0 if it can't be played. */
async function recording({ audio, to }: Out, at: number, url: string, volume: number, most = Infinity) {
	const buffer = await load(audio, url);
	// Better silent than late.
	if (!buffer || audio.currentTime > at + 1) return 0;
	const from = Math.max(at, audio.currentTime);
	const length = Math.min(most, buffer.duration);
	const clip = audio.createBufferSource();
	clip.buffer = buffer;
	const gain = audio.createGain();
	gain.gain.setValueAtTime(volume, from);
	if (length < buffer.duration) {
		gain.gain.setValueAtTime(volume, from + length - 0.1);
		gain.gain.linearRampToValueAtTime(0, from + length);
	}
	clip.connect(gain).connect(to);
	clip.start(from, 0, length);
	return length;
}
/** "Paper/Next Page" by OxidVideos, from Pixabay. It is quiet, so it is turned up. */
const turnPage = (out: Out, at: number) => void recording(out, at, pageUrl, 3);
/** One "ha" from deep in the throat: a puff of air, then a rough voice through an open mouth. */
function ha(out: Out, at: number, pitch: Curve, length: number, volume: number, mouth: Curve, air: number, size = 1) {
	const body = loudness(out, [[0, 0], [0.25, 0.8], [0.5, 1], [0.75, 0.7], [1, 0]].map(([t, v]) => [t, v * volume]), at, length);
	const voice = tone(out, 'sawtooth', wander(pitch, length, 0.012), at, length);
	const lips = filter(out, 'lowpass', 800, 0.7);
	follow(lips.frequency, mouth, at, length);
	voice.connect(lips);
	const puff = loudness(out, [[0, air], [0.35, air * 0.35], [1, air * 0.5]], at, length);
	breath(out, at, length).connect(puff).connect(lips);
	// A big animal: the "ah" sits a little lower than a person's.
	for (const [centre, q, amount] of [[640, 4, 2.2], [1080, 6, 1.5], [2350, 7, 1.1], [3200, 7, 0.5]]) {
		const shape = filter(out, 'bandpass', centre * size, q);
		const gain = out.audio.createGain();
		gain.gain.value = amount;
		lips.connect(shape).connect(gain).connect(body);
	}
	body.connect(out.to);
}
/** "Mwaaah-ha-ha-ha-ha...": very pleased with itself, and running out of breath. Slower is also deeper. */
function evilLaugh(out: Out, at: number, volume = 1, speed = 1) {
	const scaled = (curve: Curve): Curve => curve.map(([t, v]) => [t, v * speed]);
	ha(out, at, scaled([[0, 150], [0.2, 255], [0.5, 280], [0.75, 265], [1, 190]]), 0.3 / speed, volume, scaled([[0, 350], [0.35, 1000], [0.7, 1500], [1, 900]]), 0.05, speed);
	const laughs = [[205, 0.72], [172, 0.6], [150, 0.5], [165, 0.58], [135, 0.38], [122, 0.28], [112, 0.18]];
	for (const [n, [pitch, loud]] of laughs.entries()) {
		const from = at + (0.34 + n * 0.22) / speed;
		ha(out, from, scaled([[0, pitch * 0.9], [0.3, pitch * 1.04], [1, pitch * 0.84]]), 0.15 / speed, volume * loud, scaled([[0, 2200], [0.4, 3800], [1, 1800]]), 0.3, speed);
	}
}
/** A beaten wolf: one yap, then a small whine that sinks away. */
function tamed(out: Out, at: number, volume = 1) {
	yap(out, at, volume);
	const [from, length] = [at + 0.58, 0.5];
	const body = loudness(out, [[0, 0], [0.2, 0.4 * volume], [0.6, 0.3 * volume], [1, 0]], from, length);
	const voice = tone(out, 'triangle', [[0, 640], [0.25, 760], [1, 430]], from, length);
	shake(out, voice.frequency, 11, 14, from, length);
	voice.connect(body).connect(out.to);
}

// ---- What is heard when ----

type Sound = (out: Out, at: number) => void;
/** How much of the recorded laugh plays when a wolf gets away, in seconds. */
const SHORT_LAUGH = 2.6;
const flock: Sound = (out, at) => {
	bell(out, at, 0.7);
	baa(out, at, 230, 0.7, 0.7, 'happy');
	baa(out, at + 0.22, 390, 0.5, 0.55, 'happy');
	baa(out, at + 0.5, 290, 0.8, 0.6, 'happy');
	baa(out, at + 0.85, 430, 0.6, 0.55, 'happy');
	bell(out, at + 1, 0.7);
};
/** "Ga-dum": two plain notes, the second one higher. Goes straight out, as the levels here suit it. */
const gadum: Sound = ({ audio }, at) => {
	for (const [pitch, late] of [[440, 0], [660, 0.14]]) {
		const from = at + late;
		const note = audio.createOscillator();
		const volume = audio.createGain();
		note.type = 'triangle';
		note.frequency.value = pitch;
		volume.gain.setValueAtTime(0.15, from);
		volume.gain.exponentialRampToValueAtTime(0.001, from + 0.35);
		note.connect(volume).connect(audio.destination);
		note.start(from);
		note.stop(from + 0.36);
	}
};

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
		turn: gadum,
		start: turnPage,
		hurry: (out, at) => ticking(out, at, 12),
		end: (out, at) => howl(out, at, 430, 1.9),
		caught: (out, at) => yap(out, at, 1.2),
		// The flock cheers over a beaten wolf.
		sheepWin: (out, at) => {
			tamed(out, at);
			flock(out, at + 1.1);
		},
		away: (out, at) => {
			if (laughUrl) void recording(out, at, laughUrl, 1, SHORT_LAUGH);
			else evilLaugh(out, at, 1.3);
		},
		// It laughs three times, each slower and deeper. In between, the flock is sorry.
		wolfWins: async (out, at) => {
			if (laughUrl) {
				const length = await recording(out, at, laughUrl, 1);
				baa(out, at + length, 250, 0.7, 0.6, 'sad');
				baa(out, at + length + 0.55, 370, 0.7, 0.5, 'sad');
				return;
			}
			evilLaugh(out, at, 1.3);
			baa(out, at + 1.95, 250, 0.7, 0.6, 'sad');
			evilLaugh(out, at + 2.7, 1.3, 0.81);
			baa(out, at + 5.2, 370, 0.7, 0.5, 'sad');
			evilLaugh(out, at + 6.1, 1.5, 0.6);
		}
	}
};

let playing: GainNode | undefined;
export function perform(audio: BaseAudioContext, game: GameId, cue: Cue, at = audio.currentTime + 0.02) {
	// A long laugh must not carry on into the next round.
	if (playing?.context === audio) playing.gain.setTargetAtTime(0, audio.currentTime, 0.06);
	const master = audio.createGain();
	playing = master;
	master.gain.value = 0.5;
	// Evens out moments when several animals call at once.
	const level = audio.createDynamicsCompressor();
	master.connect(level).connect(audio.destination);
	SOUNDS[game][cue]?.({ audio, to: master }, at);
}
