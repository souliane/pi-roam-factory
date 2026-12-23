// One composer's dictation on the page: the microphone, the socket, and the text as it comes. `start` is called from a
// tap (the audio context is made before anything is awaited, as iOS needs); `stop` lets the last words arrive.

import { objectIn, textOf } from "../shared/json.ts";
import { closeSound, NOTHING_OWED, type Owed, owedAfter, settled, silence, toPcm16 } from "./audio.ts";

export type Phase = "idle" | "starting" | "listening" | "finishing";

export type Problem = "noMicrophone" | "noService" | "lost" | "incomplete";

export type DictationOptions = {
	/** A single-use address of the listening socket. */
	readonly address: () => Promise<string>;
	readonly onText: (text: string) => void;
	readonly onPhase: (phase: Phase) => void;
	readonly onProblem: (problem: Problem | undefined) => void;
};

/** How long `stop` waits for the last text. */
const FINISH_MS = 15_000;

/** The service's default end-of-speech pause, in seconds: less than the silence `stop` sends. */
const PAUSE_S = 0.8;

/** How long `stop` waits for the microphone to hand over what it recorded last. */
const TAIL_MS = 250;

export class Dictation {
	readonly #options: DictationOptions;
	#phase: Phase = "idle";
	/** Counts starts and ends: what was awaited for an earlier one does nothing. */
	#turn = 0;
	#owed: Owed = NOTHING_OWED;
	/** Whether the service has heard everything `stop` sent. */
	#heard = false;
	#stream: MediaStream | undefined;
	#context: AudioContext | undefined;
	#processor: ScriptProcessorNode | undefined;
	#socket: WebSocket | undefined;
	#timer: ReturnType<typeof setTimeout> | undefined;
	#tailTimer: ReturnType<typeof setTimeout> | undefined;
	/** Set by `stop` until the microphone's last samples are sent. */
	#tail: (() => void) | undefined;
	/** Who waits in `finish`. */
	readonly #waiting: ((complete: boolean) => void)[] = [];

	constructor(options: DictationOptions) {
		this.#options = options;
	}

	get phase(): Phase {
		return this.#phase;
	}

	/** Starts when idle, stops when listening, gives up when starting or finishing. */
	toggle(): void {
		if (this.#phase === "idle") void this.start();
		else if (this.#phase === "listening") this.stop();
		else this.end();
	}

	async start(): Promise<void> {
		if (this.#phase !== "idle") return;
		const turn = ++this.#turn;
		this.#options.onProblem(undefined);
		this.#set("starting");
		this.#owed = NOTHING_OWED;
		this.#heard = false;
		let problem: Problem = "noMicrophone";
		// biome-ignore lint/plugin: `problem` names the step that failed, in words the person can act on
		try {
			const context = new AudioContext();
			this.#context = context;
			const stream = await navigator.mediaDevices.getUserMedia({
				audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
			});
			if (turn !== this.#turn) return stopTracks(stream);
			this.#stream = stream;
			await context.resume();
			problem = "noService";
			const address = await this.#options.address();
			if (turn !== this.#turn) return;
			this.#open(address, turn);
		} catch {
			if (turn !== this.#turn) return;
			this.#options.onProblem(problem);
			this.end();
		}
	}

	/** Stops as `stop` does; answers once nothing more is written: whether all that was said is. */
	finish(): Promise<boolean> {
		if (this.#phase === "idle") return Promise.resolve(true);
		return new Promise((resolve) => {
			this.#waiting.push(resolve);
			if (this.#phase !== "finishing") this.stop();
		});
	}

	/** Stops the microphone and waits for the text of what was said. */
	stop(): void {
		const socket = this.#socket;
		if (this.#phase !== "listening" || socket === undefined) {
			this.end();
			return;
		}
		if (socket.readyState !== WebSocket.OPEN) {
			this.#fail();
			return;
		}
		this.#set("finishing");
		this.#tail = () => {
			this.#tail = undefined;
			clearTimeout(this.#tailTimer);
			this.#release();
			for (const frame of silence(1.5)) socket.send(frame);
			// The service reads in order: its answer to this comes after it has heard all of the above, so from then on
			// what is owed is all there is.
			socket.send(JSON.stringify({ type: "vad", silence: PAUSE_S }));
		};
		this.#tailTimer = setTimeout(() => this.#tail?.(), TAIL_MS);
		this.#timer = setTimeout(() => this.#fail(), FINISH_MS);
	}

	/** Ends at once: nothing more is written. */
	end(): void {
		this.#end(false);
	}

	#end(complete: boolean): void {
		this.#turn++;
		clearTimeout(this.#timer);
		clearTimeout(this.#tailTimer);
		this.#tail = undefined;
		this.#release();
		closeSound(this.#context);
		this.#context = undefined;
		const socket = this.#socket;
		this.#socket = undefined;
		socket?.close();
		this.#set("idle");
		for (const resolve of this.#waiting.splice(0)) resolve(complete);
	}

	/** Ends with words still to come. */
	#fail(): void {
		this.#options.onProblem("incomplete");
		this.end();
	}

	#open(address: string, turn: number): void {
		const socket = new WebSocket(`${location.origin.replace(/^http/, "ws")}${address}`);
		this.#socket = socket;
		socket.onmessage = (event) => {
			if (turn === this.#turn) this.#told(socket, objectIn(String(event.data)));
		};
		socket.onclose = () => {
			if (turn !== this.#turn) return;
			if (this.#phase === "finishing") {
				this.#fail();
				return;
			}
			this.#options.onProblem(this.#phase === "starting" ? "noService" : "lost");
			this.end();
		};
	}

	/** A message of the service. */
	#told(socket: WebSocket, message: Readonly<Record<string, unknown>>): void {
		const type = textOf(message.type) ?? "";
		const text = textOf(message.text)?.trim() ?? "";
		if (type === "ready") this.#listen(socket);
		this.#owed = owedAfter(this.#owed, type);
		if (type === "final" && text !== "") this.#options.onText(text);
		if (type === "vad") this.#heard = true;
		if (this.#phase === "finishing" && this.#heard && settled(this.#owed)) this.#end(true);
	}

	#listen(socket: WebSocket): void {
		const context = this.#context;
		const stream = this.#stream;
		if (context === undefined || stream === undefined) return;
		const processor = context.createScriptProcessor(4096, 1, 1);
		processor.onaudioprocess = (event) => {
			if (socket.readyState !== WebSocket.OPEN) return;
			socket.send(toPcm16(event.inputBuffer.getChannelData(0), event.inputBuffer.sampleRate));
			this.#tail?.();
		};
		context.createMediaStreamSource(stream).connect(processor);
		processor.connect(context.destination);
		this.#processor = processor;
		this.#set("listening");
	}

	#release(): void {
		if (this.#processor) this.#processor.onaudioprocess = null;
		this.#processor?.disconnect();
		this.#processor = undefined;
		if (this.#stream) stopTracks(this.#stream);
		this.#stream = undefined;
	}

	#set(phase: Phase): void {
		if (this.#phase === phase) return;
		this.#phase = phase;
		this.#options.onPhase(phase);
	}
}

function stopTracks(stream: MediaStream): void {
	for (const track of stream.getTracks()) track.stop();
}
