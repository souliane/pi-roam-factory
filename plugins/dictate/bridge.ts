// The two sockets on the server, each reached through a single-use address and bridged to the speech service: `WS
// <LISTEN_PATH>` to its `/listen`, `WS <SPEAK_PATH>/<session>` to its `/speak/stream`. The page talks only to Pi; Pi
// signs in to the service with the token. Of the page's frames only what is named here passes, the service's all do.

import {
	type Ctx,
	contribute,
	type FacetHost,
	type PiRoamPrincipal,
	SessionId,
	type Static,
	until,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import { callerKey, Http, SessionAccess } from "@earendil-works/pi-roam/v1/server";
import { fits, objectIn } from "../shared/json.ts";
import { personIn } from "./caller.ts";
import { LISTEN_PATH, SPEAK_PATH, Speak } from "./contract.ts";
import { dictatePlugin } from "./plugin.ts";
import { mannerAsked } from "./speech.ts";
import { listenUrl, readSpeech, type Speech, speakUrl } from "./speech-config.ts";

/** The largest frame the page sends: microphone frames are a few KB, a sentence less. */
const MAX_PAYLOAD = 64 * 1024;

/** Sentences of one reading the service hasn't said yet; the page asks for a few at a time. */
const MAX_WAITING = 16;

/** What the bridge uses of the page's socket (the `ws` package's, whose types a plugin doesn't get). */
type PageSocket = {
	readonly OPEN: number;
	readonly readyState: number;
	readonly send: (data: string | Uint8Array) => void;
	readonly close: (code: number, reason: string) => void;
	readonly on: (event: "message", listener: (data: Buffer, binary: boolean) => void) => void;
	readonly once: (event: "close", listener: () => void) => void;
};

type Frame = Uint8Array<ArrayBuffer> | string;

/** One of the two uses of the speech service. */
type Line = {
	readonly url: (speech: Speech) => string;
	/** Sockets one person may hold at once (tabs and devices), what is said past it, and how many each holds now. */
	readonly most: number;
	readonly tooMany: string;
	readonly open: Map<string, number>;
	/** What a new socket passes on of the page's frames, and hears of the service's. */
	readonly filter: () => Filter;
};

type Filter = {
	/** The frame the service gets for the page's: `undefined` for none, `"close"` for a page asking too much. */
	readonly up: (data: Buffer, binary: boolean) => Frame | undefined | "close";
	readonly down?: (text: string) => void;
};

const LISTENING: Line = {
	url: listenUrl,
	most: 4,
	tooMany: "Too many dictations",
	open: new Map(),
	// Audio is copied out of the socket's buffer: the upstream socket takes plain `ArrayBuffer` views only.
	filter: () => ({
		up: (data, binary) => {
			if (binary) return Uint8Array.from(data);
			const text = data.toString();
			return isCommand(text) ? text : undefined;
		},
	}),
};

const READING: Line = {
	url: speakUrl,
	most: 4,
	tooMany: "Too many readings",
	open: new Map(),
	filter: () => {
		const waiting = new Set<string>();
		return {
			up: (data, binary) => {
				if (binary) return undefined;
				const asked = askedOf(data.toString());
				if (asked === undefined) return undefined;
				if (asked === "cancel") return CANCEL;
				if (waiting.size >= MAX_WAITING) return "close";
				waiting.add(asked.id);
				const { type, id, text, ...manner } = asked;
				return JSON.stringify({ type, id, text, ...mannerAsked(manner) });
			},
			down: (text) => {
				const { type, id } = objectIn(text);
				if (type === "done" || type === "error") waiting.delete(String(id));
			},
		};
	},
};

/** Silence: everything asked for is given up. */
const CANCEL = JSON.stringify({ type: "cancel" });

/** Why the reading socket closes for someone who may not read the conversation. */
const NOT_YOURS = "Not yours to read";

/** Serves both sockets on `host`. */
export function serveBridge(host: FacetHost<PiRoamPrincipal>): void {
	contribute(host, dictatePlugin.id("bridge"), (self) => {
		self.contribute(Http, {
			sockets: {
				[LISTEN_PATH]: { handler: (socket, _request, ctx) => bridge(socket, ctx, LISTENING) },
				[`${SPEAK_PATH}/:session`]: {
					handler: (socket, request, ctx) =>
						bridge(socket, ctx, READING, () => mayRead(request.params.session, socket, ctx)),
				},
			},
			maxPayload: MAX_PAYLOAD,
		});
	});
}

/** Whether a text frame of the page is one the service's `/listen` takes from it. */
export function isCommand(text: string): boolean {
	const { type } = objectIn(text);
	return type === "reset" || type === "vad";
}

/** What a text frame of the page asks of the reading socket; `undefined` for anything it doesn't take. */
export function askedOf(text: string): Static<typeof Speak> | "cancel" | undefined {
	const frame = objectIn(text);
	if (frame.type === "cancel") return "cancel";
	return fits(Speak, frame) ? frame : undefined;
}

/**
 * Whether the person of `ctx` may read `session`'s conversation, and so have it read to them; the `socket` closes once
 * they no longer may.
 */
async function mayRead(session: string | undefined, socket: PageSocket, ctx: Ctx): Promise<boolean> {
	const caller = personIn(ctx);
	if (caller === undefined || !fits(SessionId, session)) return false;
	const access = await ctx.get(SessionAccess, { session, callerKey: callerKey(caller) });
	const closed = new AbortController();
	socket.once("close", () => {
		closed.abort();
		access.release();
	});
	const reads = (answer: { readonly ticks: readonly string[] } | null) => answer?.ticks.includes("read") === true;
	// Its first answer once loaded (`undefined` until then).
	if (!reads(await until(access.answer, (answer) => answer !== undefined, ctx))) return false;
	const end = () => socket.close(1008, NOT_YOURS);
	void until(access.answer, (answer) => !reads(answer), withAbortSignal(closed.signal, ctx)).then(end, end);
	return true;
}

/** Bridges a signed-in person's `socket` to the speech service, as `line` says, once `allowed` lets them. */
async function bridge(
	socket: PageSocket,
	ctx: Ctx,
	line: Line,
	allowed: () => Promise<boolean> = async () => true,
): Promise<void> {
	const person = personIn(ctx)?.person;
	if (person === undefined) {
		socket.close(1008, "Sign in first");
		return;
	}
	const count = line.open.get(person) ?? 0;
	if (count >= line.most) {
		socket.close(1008, line.tooMany);
		return;
	}
	line.open.set(person, count + 1);
	socket.once("close", () => {
		const left = (line.open.get(person) ?? 1) - 1;
		if (left > 0) line.open.set(person, left);
		else line.open.delete(person);
	});
	const { up, down } = line.filter();
	// Frames that come before the service answers wait for it: the first words are not lost.
	const early: Frame[] = [];
	let upstream: WebSocket | undefined;
	socket.on("message", (data, binary) => {
		const frame = up(data, binary);
		if (frame === undefined) return;
		if (frame === "close") socket.close(1008, "Too much at once");
		else if (upstream?.readyState === WebSocket.OPEN) upstream.send(frame);
		else if (early.length < 256) early.push(frame);
	});
	socket.once("close", () => upstream?.close());
	if (!(await allowed())) {
		socket.close(1008, NOT_YOURS);
		return;
	}
	const speech = await readSpeech();
	if (speech === undefined) {
		socket.close(1013, "No speech service configured");
		return;
	}
	const headers = { Authorization: `Bearer ${speech.token}` };
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: Node's WebSocket (undici) takes headers there, which the browser's type doesn't know
	upstream = new WebSocket(line.url(speech), { headers } as unknown as string[]);
	const service = upstream;
	service.binaryType = "arraybuffer";
	service.addEventListener("open", () => {
		for (const frame of early.splice(0)) service.send(frame);
	});
	service.addEventListener("message", ({ data }) => {
		if (typeof data === "string") down?.(data);
		if (socket.readyState === socket.OPEN) socket.send(typeof data === "string" ? data : new Uint8Array(data));
	});
	const lost = () => socket.close(1011, "Speech service closed");
	service.addEventListener("close", lost);
	service.addEventListener("error", lost);
	if (socket.readyState !== socket.OPEN) service.close();
}
