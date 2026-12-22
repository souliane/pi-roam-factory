// The browser's socket for the page's tests: the test speaks for the server.

export class Socket {
	static readonly OPEN = 1;
	static opened: Socket[] = [];
	readyState = 1;
	binaryType = "blob";
	readonly sent: (string | Int16Array)[] = [];
	onmessage: ((event: { data: string | ArrayBuffer }) => void) | null = null;
	onclose: (() => void) | null = null;
	readonly url: string;
	constructor(url: string) {
		this.url = url;
		Socket.opened.push(this);
	}
	send(data: string | Int16Array) {
		this.sent.push(data);
	}
	close() {
		this.readyState = 3;
	}
	says(type: string, text?: string) {
		this.onmessage?.({ data: JSON.stringify({ type, text }) });
	}
	/** An utterance, spoken, ended and written. */
	hears(text: string) {
		this.says("speech_start");
		this.says("speech_end");
		this.says("final", text);
	}
	/** What the page asked to have said, in order. */
	get asked(): { id: string; text: string; voice: string | null; language: string | null; speed: number }[] {
		return this.#frames("speak");
	}
	/** How often the page asked for silence. */
	get cancels(): number {
		return this.#frames("cancel").length;
	}
	#frames<T>(type: string): T[] {
		const frames = this.sent.flatMap((frame) => (typeof frame === "string" ? [JSON.parse(frame)] : []));
		return frames.filter((frame) => frame.type === type);
	}
	/** The service says sentence `id`: its start, `pieces` pieces of audio, its end. */
	speaks(id: string, pieces = 1) {
		this.onmessage?.({ data: JSON.stringify({ type: "start", id, sampleRate: 24_000 }) });
		for (let i = 0; i < pieces; i++) this.onmessage?.({ data: audioFrame(id, [1, -2, 3]) });
		this.onmessage?.({ data: JSON.stringify({ type: "done", id, cancelled: false }) });
	}
	/** Whether the page has said that it sent everything. */
	get finished() {
		return this.sent.some((frame) => typeof frame === "string" && frame.includes('"vad"'));
	}
}

/** A piece of audio as the speech service sends it. */
export function audioFrame(id: string, samples: readonly number[]): ArrayBuffer {
	const name = new TextEncoder().encode(id);
	return Uint8Array.from([name.length, ...name, ...new Uint8Array(Int16Array.from(samples).buffer)]).buffer;
}
