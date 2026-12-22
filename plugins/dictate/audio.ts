// The microphone's samples as the speech service takes them, and what its messages say is still to come. Pure.

/** The service's sample rate. */
export const TARGET_RATE = 16_000;

/** A silence frame's samples (200 ms). */
const SILENCE_FRAME = 3200;

/** Samples at `rate` as 16 kHz PCM16: each output sample is the mean of the input samples it covers. */
export function toPcm16(input: Float32Array, rate: number): Int16Array<ArrayBuffer> {
	const ratio = rate / TARGET_RATE;
	const out = new Int16Array(Math.floor(input.length / ratio));
	for (let i = 0; i < out.length; i++) {
		const from = Math.floor(i * ratio);
		const to = Math.min(input.length, Math.max(from + 1, Math.floor((i + 1) * ratio)));
		let sum = 0;
		for (let j = from; j < to; j++) sum += input[j] ?? 0;
		const value = Math.max(-1, Math.min(1, sum / Math.max(1, to - from)));
		out[i] = value < 0 ? value * 0x80_00 : value * 0x7f_ff;
	}
	return out;
}

/** `seconds` of silence in frames: sent on stop, so the service ends the last utterance. */
export function silence(seconds: number): Int16Array<ArrayBuffer>[] {
	const frames = Math.ceil((seconds * TARGET_RATE) / SILENCE_FRAME);
	return Array.from({ length: frames }, () => new Int16Array(SILENCE_FRAME));
}

/** What the service still owes: whether an utterance is being spoken, and how many ended ones have no text yet. */
export type Owed = { readonly speaking: boolean; readonly pending: number };

export const NOTHING_OWED: Owed = { speaking: false, pending: 0 };

/** `owed` after the service's message of type `type`. */
export function owedAfter(owed: Owed, type: string): Owed {
	if (type === "speech_start") return { ...owed, speaking: true };
	if (type === "speech_end") return { speaking: false, pending: owed.pending + 1 };
	if (type === "final") return { ...owed, pending: Math.max(0, owed.pending - 1) };
	return owed;
}

/** Whether every utterance has its text. */
export function settled({ speaking, pending }: Owed): boolean {
	return !speaking && pending === 0;
}

/** Gives a page's sound back; one that is closed already needs nothing. */
export function closeSound(context: AudioContext | undefined): void {
	if (context !== undefined && context.state !== "closed") void context.close();
}
