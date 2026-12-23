// What the server tests share: a person's own link to a test server, a socket of theirs, the speech service's config, and
// a stand-in of the speech service itself.
import { once } from "node:events";
import { rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { createHost, type Host, webSocketLink } from "@earendil-works/chord";
import { BACKGROUND_CONTEXT as context, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import type { PagePerson, TestServer } from "@earendil-works/pi-roam/v1/testing";
import { objectIn } from "../../shared/json.ts";

export type Message = {
	readonly type: string;
	readonly id?: string;
	readonly text?: string;
	readonly sampleRate?: number;
	readonly cancelled?: boolean;
};
export type Closed = { readonly code: number; readonly reason: string };

/** A client host signed in as `person` with a sign-in of the sign-in plugin's own, as a page is. */
export async function signedIn(t: TestServer, { person, name }: PagePerson): Promise<Host<PiRoamPrincipal>> {
	const { token } = await t.host.root(
		async (ctx) =>
			(await ctx.get(SignIns, {})).issue(
				{ person, name, provider: "test", subject: person, label: "dictation test", kind: "browser" },
				ctx,
			),
		context,
	);
	// Node's WebSocket (undici) takes headers beside the protocols.
	const socket = new WebSocket(`ws://127.0.0.1:${t.port}/chord`, {
		headers: { authorization: `Bearer ${token}` },
	} as unknown as string[]);
	const host = createHost<PiRoamPrincipal>({ onError: (error) => console.error("client:", error) });
	host.connect(webSocketLink(socket), { principal: { kind: "server" } }, context);
	await host.load([], context);
	return host;
}

/** A socket on `path`, what it received, and how it closed. */
export function listen(t: TestServer, path: string) {
	const socket = new WebSocket(`ws://127.0.0.1:${t.port}${path}`);
	socket.binaryType = "arraybuffer";
	const messages: Message[] = [];
	const audio: Uint8Array[] = [];
	socket.addEventListener("message", ({ data }) => {
		if (typeof data === "string") messages.push(JSON.parse(data) as Message);
		else audio.push(new Uint8Array(data));
	});
	const closed = new Promise<Closed>((resolve) => {
		socket.addEventListener("close", ({ code, reason }) => resolve({ code, reason }));
	});
	/** Waits until `done` is so; the test's timeout is the guard. */
	const until = (done: () => boolean) =>
		new Promise<void>((resolve, reject) => {
			const check = () => done() && resolve();
			socket.addEventListener("message", check);
			void closed.then(({ code, reason }) => reject(new Error(`closed ${code} ${reason}`)));
			check();
		});
	return { socket, messages, audio, closed, until };
}

const before = process.env.SOULIANE_DICTATE_ENV;

/** Has the plugin read `text` as the speech service's config; `undefined`: there is none. */
export async function setEnv(folder: string, text: string | undefined): Promise<void> {
	const file = join(folder, "env");
	await rm(file, { force: true });
	if (text !== undefined) await writeFile(file, text);
	process.env.SOULIANE_DICTATE_ENV = file;
}

export function restoreEnv(): void {
	if (before === undefined) delete process.env.SOULIANE_DICTATE_ENV;
	else process.env.SOULIANE_DICTATE_ENV = before;
}

/**
 * A stand-in of the speech service: it says each sentence with one piece of audio, at once or (`slow`) when `finish` is
 * called, and keeps what it was sent and by which token.
 */
export async function fakeSpeech(token: string) {
	const heard: { readonly path: string; readonly frame: Record<string, unknown> }[] = [];
	const refused: string[] = [];
	const waiting: (() => void)[] = [];
	const control = { slow: false, connections: 0 };
	const voices = {
		engines: [
			{
				id: "one",
				name: "One",
				streaming: false,
				sampleRate: 24_000,
				voices: [{ id: "one-A", name: "Ann" }],
				languages: [{ id: "en", name: "English" }],
				defaultLanguage: "en",
			},
		],
		default: { engine: "one", voice: "one-A", language: "en" },
	};
	const allowed = (authorization: string | undefined, path: string) => {
		if (authorization === `Bearer ${token}`) return true;
		refused.push(path);
		return false;
	};
	const http = createServer(async (request, response) => {
		if (!allowed(request.headers.authorization, request.url!)) return response.writeHead(401).end();
		if (request.url === "/voices") return response.end(JSON.stringify(voices));
		let body = "";
		for await (const chunk of request) body += String(chunk);
		heard.push({ path: request.url!, frame: JSON.parse(body) as Record<string, unknown> });
		return response.end("RIFF");
	});
	// Pi Roam's own `ws`, which comes without types.
	const { WebSocketServer } = createRequire(import.meta.url)("ws") as {
		WebSocketServer: new (options: object) => Sockets;
	};
	const sockets = new WebSocketServer({
		server: http,
		verifyClient: ({ req }: { req: { url: string; headers: Record<string, string> } }) =>
			allowed(req.headers.authorization, req.url),
	});
	const open = new Set<Peer>();
	sockets.on("connection", (socket, request) => {
		control.connections++;
		open.add(socket);
		socket.on("close", () => open.delete(socket));
		socket.send(JSON.stringify({ type: "ready" }));
		const pending = new Set<string>();
		const send = (message: object) => socket.send(JSON.stringify(message));
		const say = (id: string) => {
			if (!pending.delete(id)) return;
			send({ type: "start", id, sampleRate: 24_000 });
			socket.send(Uint8Array.from([id.length, ...Buffer.from(id), 1, 0, 2, 0]));
			send({ type: "done", id, cancelled: false });
		};
		const giveUp = () => {
			for (const id of pending) send({ type: "done", id, cancelled: true });
			pending.clear();
		};
		socket.on("message", (data) => {
			const frame = objectIn(String(data));
			heard.push({ path: request.url, frame });
			if (frame.type === "cancel") {
				giveUp();
				return;
			}
			const id = String(frame.id);
			pending.add(id);
			if (control.slow) waiting.push(() => say(id));
			else say(id);
		});
	});
	http.listen(0, "127.0.0.1");
	await once(http, "listening");
	return Object.assign(control, {
		env: `VOICE_TOKEN=${token}\nSPEECH_URL=http://127.0.0.1:${(http.address() as AddressInfo).port}\n`,
		heard,
		refused,
		open,
		finish: () => {
			for (const say of waiting.splice(0)) say();
		},
		close: async () => {
			for (const socket of open) socket.terminate();
			sockets.close();
			http.close();
			await once(http, "close");
		},
	});
}

type Peer = {
	readonly on: (event: "message" | "close", listener: (data: unknown) => void) => void;
	readonly send: (data: string | Uint8Array) => void;
	readonly terminate: () => void;
};
type Sockets = {
	readonly on: (event: "connection", listener: (socket: Peer, request: { url: string }) => void) => void;
	readonly close: () => void;
};
