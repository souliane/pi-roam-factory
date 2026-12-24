// Shows a stranger's change to the agent that reviews it, and nothing else of the machine: a path is followed to where it
// really leads, through every link, and only what lies in the worktree is read. The change itself is one file beside it,
// which the engine wrote.

import { type Context, invalid } from "@earendil-works/pi-roam/v1";
import type { ExecutionEnv } from "@earendil-works/pi-roam/v1/server";
import { withSigns } from "./engine/marks.ts";
import { insideFolder } from "./inside-folder.ts";
import { LOOK_BYTES, type Look, type Seen } from "./stranger-review.ts";

/** What there is to see: the worktree, and the file with the change. */
export type Change = { readonly folder: string; readonly diff: string };

type Env = Pick<ExecutionEnv, "canonicalPath" | "fileInfo" | "listDir" | "openBinaryReader">;

export async function lookAt(
	env: Env,
	{ folder, diff }: Change,
	{ path, from }: Look,
	context: Context,
): Promise<Seen> {
	// The change is always text to git, whatever is in it: a sign that nobody expects ends no look at it.
	if (path === undefined) return linesOf(env, diff, from, context);
	const real = await insideFolder(env, folder, path, context);
	const info = await env.fileInfo(real, context);
	if (!info.ok) throw invalid("args", `${path} can't be read.`);
	if (info.value.kind === "directory") return namesIn(env, real, context);
	if (info.value.kind !== "file") throw invalid("args", `${path} is no file.`);
	if (await isBinary(env, real, context)) return { text: "(no text: a picture or another binary file)", next: null };
	return linesOf(env, real, from, context);
}

async function namesIn(env: Env, folder: string, context: Context): Promise<Seen> {
	const listed = await env.listDir(folder, context);
	if (!listed.ok) throw invalid("args", "This folder can't be read.");
	const names = listed.value
		.filter(({ name }) => name !== ".git")
		.map(({ name, kind }) => (kind === "directory" ? `${name}/` : name))
		.toSorted();
	const shown = names.map(withSigns);
	const count = howManyFit(shown);
	const more = names.length > count ? [`(${names.length - count} more)`] : [];
	return { text: [...shown.slice(0, count), ...more].join("\n"), next: null };
}

/** From `from` on, as many whole lines as fit into one answer; of a line that is longer than that, a part. */
async function linesOf(env: Env, file: string, from: Look["from"], context: Context): Promise<Seen> {
	const { byte, line } = from ?? { byte: 0, line: 1 };
	// Never more than fits: a byte takes one at least in the answer.
	const bytes = await bytesOf(env, file, { from: byte, most: LOOK_BYTES }, context);
	const isEnd = bytes.length < LOOK_BYTES;
	const all = linesIn(bytes);
	// The last may go on behind what was read.
	const whole = isEnd ? all : all.filter((each) => each.at(-1) === NEW_LINE);
	const texts = whole.map((each, at) => numbered(each, line + at));
	const count = howManyFit(texts);
	const [first] = all;
	if (count === 0 && first !== undefined) {
		const part = partThatFits(first, line);
		return { text: numbered(part, line), next: { byte: byte + part.length, line } };
	}
	const until = whole.slice(0, count).reduce((sum, { length }) => sum + length, 0);
	const next = isEnd && until === bytes.length ? null : { byte: byte + until, line: line + count };
	return { text: texts.slice(0, count).join("\n"), next };
}

/** The lines of `bytes`, each with the sign that ends it. */
function linesIn(bytes: Uint8Array): readonly Uint8Array[] {
	const lines: Uint8Array[] = [];
	for (let from = 0; from < bytes.length; ) {
		const end = bytes.indexOf(NEW_LINE, from);
		const until = end === -1 ? bytes.length : end + 1;
		lines.push(bytes.subarray(from, until));
		from = until;
	}
	return lines;
}

function numbered(bytes: Uint8Array, line: number): string {
	const text = new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes);
	return `${line}\t${withSigns(text.replace(/\n$/, ""))}`;
}

/** The first part of a line that is too long for one answer, up to a whole character. */
function partThatFits(bytes: Uint8Array, line: number): Uint8Array {
	let length = bytes.length;
	while (length > 1 && howManyFit([numbered(bytes.subarray(0, length), line)]) === 0) {
		length = Math.floor(length / 2);
		while (length > 1 && isInside(bytes[length])) length -= 1;
	}
	return bytes.subarray(0, length);
}

/** Whether a byte of UTF-8 goes on with the character before it. */
function isInside(byte: number | undefined): boolean {
	return byte !== undefined && byte >= 0x80 && byte < 0xc0;
}

/** How many of `texts` one answer holds, each on a line of its own, measured as they are sent: in JSON. */
function howManyFit(texts: readonly string[]): number {
	// For what stands around them: `{"text":…,"next":{"byte":…,"line":…}}`.
	let left = LOOK_BYTES - 200;
	const tooMany = texts.findIndex((text) => {
		left -= Buffer.byteLength(JSON.stringify(text));
		return left < 0;
	});
	return tooMany === -1 ? texts.length : tooMany;
}

/** Whether git takes `file` for binary: by a zero in its first 8000 bytes. */
async function isBinary(env: Env, file: string, context: Context): Promise<boolean> {
	return (await bytesOf(env, file, { from: 0, most: 8000 }, context)).includes(0);
}

async function bytesOf(
	env: Env,
	file: string,
	{ from, most }: { readonly from: number; readonly most: number },
	context: Context,
): Promise<Uint8Array> {
	const opened = await env.openBinaryReader(file, { noFollow: true }, context);
	if (!opened.ok) throw invalid("args", "This file can't be read.");
	try {
		const read = await opened.value.read(from, most, context);
		if (!read.ok) throw invalid("args", "This file can't be read.");
		return read.value;
	} finally {
		await opened.value.close(context);
	}
}

/** What of the change git shows as no text, by its own line in `text`: a line of a file has a sign before it. */
export function notShownIn(text: string): readonly string[] {
	return [...text.matchAll(/^\d+\tBinary files (.+) differ\r?$/gm)].map(([, files]) => files ?? "");
}

const NEW_LINE = 10;
