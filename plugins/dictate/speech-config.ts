// Where the speech service is and its token: an env file on the server's machine (`~/.config/sts-server/env`, or the
// file `SOULIANE_DICTATE_ENV` names), lines `SPEECH_URL=` and `VOICE_TOKEN=`. Read at each connection, so a new token
// needs no restart. The token never leaves the server.

import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

export type Speech = { readonly url: string; readonly token: string };

/** The service an env file's text names; `undefined` without a token or with an address that isn't http(s). */
export function parseEnv(text: string): Speech | undefined {
	const values = new Map<string, string>();
	for (const line of text.split("\n")) {
		const [, key, value] = /^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/.exec(line) ?? [];
		if (key !== undefined && value !== undefined) values.set(key, value);
	}
	const token = values.get("VOICE_TOKEN") ?? "";
	const url = (values.get("SPEECH_URL") ?? "http://127.0.0.1:8000").replace(/\/+$/, "");
	if (token === "" || !/^https?:\/\/[^\s/]+/.test(url) || !URL.canParse(url)) return undefined;
	return { url, token };
}

/** The env file's place. */
export function envFile(): string {
	return process.env.SOULIANE_DICTATE_ENV ?? join(homedir(), ".config", "sts-server", "env");
}

/** The service as the env file names it now; `undefined` with no file or an unusable one. */
export async function readSpeech(file: string = envFile()): Promise<Speech | undefined> {
	// biome-ignore lint/plugin: no file means no speech server, which the settings say
	try {
		return parseEnv(await readFile(file, "utf8"));
	} catch {
		return undefined;
	}
}

/** The service's transcribe-only socket (`/listen`). */
export function listenUrl({ url }: Speech): string {
	return `${url.replace(/^http/, "ws")}/listen`;
}

/** The service's text-to-speech socket (`/speak/stream`). */
export function speakUrl({ url }: Speech): string {
	return `${url.replace(/^http/, "ws")}/speak/stream`;
}
