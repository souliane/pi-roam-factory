// One conversation's reading aloud on the page: the new sentences of its agent's answers, in order, each asked of the
// speech service shortly before it is due, and the audio as it comes.

import type { ConversationView } from "@earendil-works/pi-roam/v1/web";
import { objectIn, textOf } from "../shared/json.ts";
import { NewAnswers } from "./answers.ts";
import type { Manner } from "./contract.ts";
import type { Voice } from "./voice.ts";

export type ReadingProblem = "notReached" | "notRead";

export type ReadingOptions = {
	readonly voice: Voice;
	/** A single-use address of the reading socket. */
	readonly address: () => Promise<string>;
	readonly manner: () => Manner;
	/** Whether something is being read. */
	readonly onReading: (reading: boolean) => void;
	readonly onProblem: (problem: ReadingProblem | undefined) => void;
};

/** Sentences asked for at a time, the one being heard included: no pause between them, and little to give up. */
const AHEAD = 3;

/** How long the service may keep silent on a sentence asked for. */
const SILENT_MS = 20_000;

/** How long the socket stays for the next sentence. */
const LINGER_MS = 30_000;

type Link = { readonly socket: WebSocket | undefined; ready: boolean };

/** A sentence asked for: how many pieces of its audio are still to be heard, and whether all have come. */
type Asked = { rate: number; playing: number; complete: boolean };

export class Reading {
	readonly #options: ReadingOptions;
	#answers: NewAnswers | undefined;
	/** The newest answer with words, and the one whose rest is not read. */
	#newest: number | undefined;
	#passed: number | undefined;
	#queue: string[] = [];
	readonly #asked = new Map<string, Asked>();
	#count = 0;
	#reading = false;
	/** The socket, from the moment its address is asked for. */
	#link: Link | undefined;
	#timer: ReturnType<typeof setTimeout> | undefined;

	constructor(options: ReadingOptions) {
		this.#options = options;
	}

	/** Takes the conversation's next view. The first one says what is old. */
	follow(view: ConversationView): void {
		if (this.#answers === undefined) {
			this.#answers = new NewAnswers(view, this.#options.manner().language ?? undefined);
			return;
		}
		const news = this.#answers.next(view);
		if (news === "stopped") {
			this.stop();
			return;
		}
		for (const { answer, sentences } of news) {
			this.#newest = answer;
			if (answer === this.#passed || sentences.length === 0) continue;
			// Not to be heard now: neither is the rest of it, which would begin in the middle.
			if (this.#options.voice.turn(this)) this.#queue.push(...sentences);
			else this.#passed = answer;
		}
		this.#pump();
	}

	/** Silent at once; the answer being read or written isn't gone on with, the next one is read. */
	stop(): void {
		this.#passed = this.#newest;
		this.#queue = [];
		if (this.#asked.size > 0 && this.#link?.ready) this.#send({ type: "cancel" });
		this.#asked.clear();
		this.#rest();
	}

	/** Stops and forgets the conversation: the next view followed says anew what is old. */
	end(): void {
		this.stop();
		this.#answers = undefined;
		this.#newest = undefined;
		this.#passed = undefined;
		this.#close();
	}

	#pump(): void {
		if (this.#queue.length === 0 && this.#asked.size === 0) {
			this.#rest();
			return;
		}
		if (!this.#reading) {
			this.#reading = true;
			this.#options.onReading(true);
		}
		if (this.#queue.length === 0) return;
		if (this.#link === undefined) void this.#connect();
		if (!this.#link?.ready) return;
		while (this.#queue.length > 0 && this.#asked.size < AHEAD) {
			const id = String(++this.#count);
			this.#asked.set(id, { rate: 0, playing: 0, complete: false });
			this.#send({ type: "speak", id, text: this.#queue.shift(), ...this.#options.manner() });
		}
		this.#watch();
	}

	/** Nothing is left to read. */
	#rest(): void {
		this.#options.voice.done(this);
		this.#watch();
		if (!this.#reading) return;
		this.#reading = false;
		this.#options.onReading(false);
	}

	#fail(problem: ReadingProblem): void {
		this.stop();
		this.#close();
		this.#options.onProblem(problem);
	}

	async #connect(): Promise<void> {
		const link: Link = { socket: undefined, ready: false };
		this.#link = link;
		this.#watch();
		// biome-ignore lint/plugin: without an address nothing is read, which is said below
		const address = await this.#options.address().catch(() => undefined);
		if (this.#link !== link) return;
		if (address === undefined) return this.#fail("notReached");
		const socket = new WebSocket(`${location.origin.replace(/^http/, "ws")}${address}`);
		socket.binaryType = "arraybuffer";
		const open: Link = { socket, ready: false };
		this.#link = open;
		socket.onmessage = ({ data }) => {
			if (this.#link !== open) return;
			if (data instanceof ArrayBuffer) return this.#hear(new Uint8Array(data));
			const message = objectIn(String(data));
			if (message.type === "ready") {
				open.ready = true;
				this.#pump();
			} else this.#told(message);
		};
		socket.onclose = () => {
			if (this.#link !== open) return;
			// Between two answers nobody misses it.
			if (this.#reading) this.#fail("notReached");
			else this.#close();
		};
	}

	/** The service's word on a sentence. */
	#told({ type, id: named, sampleRate }: Readonly<Record<string, unknown>>): void {
		const id = textOf(named) ?? "";
		const asked = this.#asked.get(id);
		if (asked === undefined) return;
		if (type === "error") {
			this.#fail("notRead");
			return;
		}
		if (type === "start") {
			asked.rate = typeof sampleRate === "number" ? sampleRate : 0;
			this.#options.onProblem(undefined);
		} else if (type === "done") asked.complete = true;
		this.#watch();
		this.#settle(id);
	}

	/** A piece of audio: the length of its sentence's id, the id, 16-bit samples. */
	#hear(frame: Uint8Array): void {
		const from = 1 + (frame[0] ?? 0);
		const id = new TextDecoder().decode(frame.subarray(1, from));
		const asked = this.#asked.get(id);
		if (asked === undefined || asked.rate === 0) return;
		asked.playing++;
		// Copied: samples may start at an odd place, which a view of 16-bit numbers can't.
		const samples = new Int16Array(frame.slice(from, frame.length - ((frame.length - from) % 2)).buffer);
		this.#watch();
		this.#options.voice.say(samples, asked.rate, () => {
			asked.playing--;
			this.#settle(id);
		});
	}

	#settle(id: string): void {
		const asked = this.#asked.get(id);
		if (asked === undefined || !asked.complete || asked.playing > 0) return;
		this.#asked.delete(id);
		this.#pump();
	}

	#send(frame: object): void {
		this.#link?.socket?.send(JSON.stringify(frame));
	}

	#close(): void {
		clearTimeout(this.#timer);
		const link = this.#link;
		this.#link = undefined;
		link?.socket?.close();
	}

	/** Starts the wait anew: for the service while it owes something, else for the next sentence. */
	#watch(): void {
		clearTimeout(this.#timer);
		if (this.#link === undefined) return;
		const owed = this.#queue.length > 0 && !this.#link.ready;
		if (owed || [...this.#asked.values()].some(({ complete }) => !complete))
			this.#timer = setTimeout(() => this.#fail("notReached"), SILENT_MS);
		else if (this.#asked.size === 0) this.#timer = setTimeout(() => this.#close(), LINGER_MS);
	}
}
