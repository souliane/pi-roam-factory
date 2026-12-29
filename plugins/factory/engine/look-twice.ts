// The file in which a repository names what a second agent has to look at, a path or a pattern on each line, and, on the
// lines that begin with `ask`, what a person is always asked about. It is read as it stands on the default branch, so no
// change can take itself out of it.

import { isUtf8 } from "node:buffer";
import { askIfThere, askRest } from "./gh.ts";
import type { RunProgram } from "./run.ts";
import { LOOK_TWICE } from "./sensitive.ts";
import type { Repository } from "./things.ts";

const [FOLDER, NAME] = LOOK_TWICE.split("/");

const MOST_LINES = 200;
const MOST_BYTES = 20_000;
const EVERY_FILE = ["*"];
const ASK = /^ask(\s+|$)/i;

/** `asked`: what follows `ask`. `trouble`: why the file can't be used, as the end of a sentence; then all is named. */
export type Marks = {
	readonly patterns: readonly string[];
	readonly asked: readonly string[];
	readonly trouble: string | null;
};

export async function readMarks(
	run: RunProgram,
	{ name, newest }: Pick<Repository, "name" | "newest">,
): Promise<Marks> {
	// By its folder's list: asked for by its own path, a link would show what it leads to, and nobody is asked about that.
	const folder = await askIfThere(run, `repos/${name}/contents/${FOLDER}?ref=${newest.head}`);
	if (folder === null) return { patterns: [], asked: [], trouble: null };
	if (!Array.isArray(folder.value)) return unusable(`${FOLDER} is no folder`);
	const entry = folder.list.find((each) => each.at("name").text === NAME);
	if (entry === undefined) return { patterns: [], asked: [], trouble: null };
	if (entry.at("type").text !== "file") return unusable("it is no plain file");
	if (entry.at("size").number > MOST_BYTES) return unusable("it is too large");

	const blob = await askRest(run, `repos/${name}/git/blobs/${entry.at("sha").text}`);
	return marksIn(Buffer.from(blob.at("content").text, "base64"));
}

function marksIn(bytes: Buffer): Marks {
	if (!isUtf8(bytes)) return unusable("it isn't text in UTF-8");
	const lines = bytes
		.toString("utf8")
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter((line) => line !== "" && !line.startsWith("#"));
	if (lines.length > MOST_LINES) return unusable(`it has more than ${MOST_LINES} lines`);
	const asked = lines.filter((line) => ASK.test(line)).map((line) => line.replace(ASK, ""));
	return { patterns: lines.filter((line) => !ASK.test(line)), asked, trouble: null };
}

function unusable(trouble: string): Marks {
	return { patterns: EVERY_FILE, asked: EVERY_FILE, trouble };
}
