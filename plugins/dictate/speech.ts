// What the server asks the speech service itself, for a person's settings: its voices, and a sample of one.

import { fits, isObject, objectIn } from "../shared/json.ts";
import { type Manner, Voices } from "./contract.ts";
import { readSpeech } from "./speech-config.ts";

/** How long the service may take to list its voices, and to speak a sample. */
const VOICES_MS = 5000;
const SAMPLE_MS = 20_000;

/** The voices the service offers; `null` when it doesn't answer or not as expected. */
export async function voicesOffered(): Promise<Voices | null> {
	const response = await asked("/voices", VOICES_MS);
	return response === undefined ? null : voicesOf(objectIn(await response.text()));
}

/** `answer`, the service's `/voices`, as a page gets it; `null` for anything else. */
export function voicesOf(answer: unknown): Voices | null {
	const { engines, default: chosen } = isObject(answer) ? answer : {};
	const voices = {
		voice: isObject(chosen) ? chosen.voice : undefined,
		engines: listOf(engines, (engine) => ({
			name: engine.name,
			voices: listOf(engine.voices, named),
			languages: listOf(engine.languages, named),
		})),
	};
	return fits(Voices, voices) ? voices : null;
}

/** Each object of a list as `as` makes it; `undefined` for what is no list. */
function listOf<T>(value: unknown, as: (each: Readonly<Record<string, unknown>>) => T): T[] | undefined {
	return Array.isArray(value) ? value.map((each) => as(isObject(each) ? each : {})) : undefined;
}

function named({ id, name }: Readonly<Record<string, unknown>>) {
	return { id, name };
}

/** A few words the service speaks as `manner` says, as a WAV file; `null` when it doesn't. */
export async function sampleSpoken(manner: Manner): Promise<Uint8Array | null> {
	const text = sampleText(manner.language ?? "en");
	const response = await asked("/speak", SAMPLE_MS, { text, ...mannerAsked(manner) });
	return response === undefined ? null : new Uint8Array(await response.arrayBuffer());
}

/** The words of a sample in `language`: its name and today's date, which need no translation of ours. */
export function sampleText(language: string, today: Date = new Date()): string {
	const name = new Intl.DisplayNames([language], { type: "language" }).of(language) ?? language;
	return `${name}. ${new Intl.DateTimeFormat(language, { dateStyle: "full" }).format(today)}.`;
}

/** `manner` as the service takes it: what is `null` is left to it. */
export function mannerAsked({ voice, language, speed }: Manner) {
	return { ...(voice === null ? {} : { voice }), ...(language === null ? {} : { language }), speed };
}

/** The service's answer within `ms`; `undefined` when there is none, or a refusal: the page says that it isn't reachable. */
async function asked(path: string, ms: number, body?: object): Promise<Response | undefined> {
	const speech = await readSpeech();
	if (speech === undefined) return undefined;
	const authorization = { authorization: `Bearer ${speech.token}` };
	const post = { method: "POST", headers: { ...authorization, "content-type": "application/json" } };
	const init = body === undefined ? { headers: authorization } : { ...post, body: JSON.stringify(body) };
	// biome-ignore lint/plugin: why it can't be reached is the service's own log's to say, not the page's
	try {
		const response = await fetch(`${speech.url}${path}`, { ...init, signal: AbortSignal.timeout(ms) });
		return response.ok ? response : undefined;
	} catch {
		return undefined;
	}
}
