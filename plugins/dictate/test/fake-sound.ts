// A sound of the browser's audio graph for the page's tests: the test says when it was heard.

/** A sound lined up: `heard` once it was. */
export class Sound {
	buffer: { readonly duration: number; readonly data: Float32Array } | undefined;
	onended: (() => void) | null = null;
	at = 0;
	stopped = false;
	/** The sounds lined up beside it. */
	readonly #among: Sound[];
	constructor(among: Sound[]) {
		this.#among = among;
	}
	connect() {}
	disconnect() {}
	start(at: number) {
		this.at = at;
		this.#among.push(this);
	}
	stop() {
		this.stopped = true;
	}
	heard() {
		this.#among.splice(this.#among.indexOf(this), 1);
		this.onended?.();
	}
}
