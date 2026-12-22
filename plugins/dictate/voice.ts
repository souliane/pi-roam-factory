// The page's one voice: whatever is read aloud on this page sounds through it, one thing at a time, and all of it stops
// at once (`hush`): when the person sends, and for as long as someone dictates (`hold`), so the microphone never hears
// it. Browsers let a page sound only after a press in it (`unlock`), iOS each page anew.

import { closeSound } from "./audio.ts";

/** The operating system's audio session (Safari): iPhones mute the page's sound with their silent switch without it. */
type AudioSession = { type: string };

export class Voice {
	#context: AudioContext | undefined;
	readonly #sounding = new Set<AudioBufferSourceNode>();
	/** When what is lined up ends, by the context's clock. */
	#end = 0;
	readonly #holds = new Set<object>();
	#speaker: object | undefined;
	readonly #hushed = new Set<() => void>();
	readonly #watchers = new Set<() => void>();

	/** Lets the page sound from now on. Call it from a press. */
	unlock(): void {
		if (typeof AudioContext === "undefined" || this.unlocked) return;
		if (this.#context === undefined) {
			this.#context = new AudioContext();
			this.#context.onstatechange = () => this.#tell();
		}
		const tell = () => this.#tell();
		// Refused, the page stays silent, which `unlocked` then says.
		void this.#context.resume().then(tell, tell);
	}

	/** Whether the page may sound. */
	get unlocked(): boolean {
		return this.#context?.state === "running";
	}

	/** Calls `watcher` when `unlocked` may have changed, until the answered call. */
	readonly subscribe = (watcher: () => void): (() => void) => {
		this.#watchers.add(watcher);
		return () => this.#watchers.delete(watcher);
	};

	/** Gives the page's sound back until the next `unlock`. */
	close(): void {
		this.hush();
		closeSound(this.#context);
		this.#context = undefined;
		this.#tell();
	}

	/** Stops everything that is said. */
	hush(): void {
		for (const stop of [...this.#hushed]) stop();
		this.#speaker = undefined;
		this.#cut();
	}

	/** Calls `stop` at each `hush`, until the answered call. */
	onHush(stop: () => void): () => void {
		this.#hushed.add(stop);
		return () => this.#hushed.delete(stop);
	}

	/** Hushes and keeps silent until `by` lets go (`release`). */
	hold(by: object): void {
		this.#holds.add(by);
		this.hush();
	}

	release(by: object): void {
		this.#holds.delete(by);
	}

	/** Whether `speaker` may speak now: the page may sound, nobody dictates and nobody else speaks. It is theirs then. */
	turn(speaker: object): boolean {
		if (!this.unlocked || this.#holds.size > 0) return false;
		if (this.#speaker !== undefined && this.#speaker !== speaker) return false;
		this.#speaker = speaker;
		return true;
	}

	/** `speaker` is done, or gives up: what it still had to say is silent. */
	done(speaker: object): void {
		if (this.#speaker !== speaker) return;
		this.#speaker = undefined;
		this.#cut();
	}

	/** Lines up 16-bit samples after what is said now; `ended` once they were heard. */
	say(samples: Int16Array, rate: number, ended: () => void): void {
		if (this.#context === undefined || samples.length === 0) {
			ended();
			return;
		}
		const buffer = this.#context.createBuffer(1, samples.length, rate);
		buffer.getChannelData(0).set(Float32Array.from(samples, (sample) => sample / 0x80_00));
		this.#play(this.#context, buffer, ended);
	}

	/** Says a whole audio file in place of anything else. */
	async sayFile(file: Uint8Array): Promise<void> {
		this.hush();
		const speaker = {};
		const context = this.#context;
		const buffer = await context?.decodeAudioData(Uint8Array.from(file).buffer);
		if (context !== undefined && buffer !== undefined && this.turn(speaker))
			this.#play(context, buffer, () => this.done(speaker));
	}

	#play(context: AudioContext, buffer: AudioBuffer, ended: () => void): void {
		setSession("playback");
		const source = context.createBufferSource();
		source.buffer = buffer;
		source.connect(context.destination);
		source.onended = () => {
			if (!this.#sounding.delete(source)) return;
			if (this.#sounding.size === 0) setSession("auto");
			ended();
		};
		this.#sounding.add(source);
		const start = Math.max(this.#end, context.currentTime);
		this.#end = start + buffer.duration;
		source.start(start);
	}

	#cut(): void {
		for (const source of this.#sounding) {
			source.onended = null;
			source.stop();
			source.disconnect();
		}
		if (this.#sounding.size > 0) setSession("auto");
		this.#sounding.clear();
		this.#end = 0;
	}

	#tell(): void {
		for (const watcher of [...this.#watchers]) watcher();
	}
}

function setSession(type: "playback" | "auto"): void {
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: Safari's own, which the browser types don't know; it may be missing
	const session = (navigator as { audioSession?: AudioSession }).audioSession;
	if (session !== undefined) session.type = type;
}

/** This page's voice. */
export const pageVoice = new Voice();
