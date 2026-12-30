// Which files of a change the repository names (`look-twice.ts`): as sensitive, so that a second agent looks at a change of
// them, or with `ask`, so that a person is asked before it is merged. A line that means a file and doesn't reach it would
// be a silence nobody notices, so in doubt it reaches too much: as it is written it counts before it is a pattern, upper
// and lower case are alike, and a dot is a letter like any other.

import { withSigns } from "./marks.ts";
import { type ChangedFile, short } from "./weakened.ts";

/** Where the repository names them. */
export const LOOK_TWICE = ".factory/look-twice";

const MOST = 30;
/** What a card has room for. */
const MOST_ASKED = 5;
const MOST_LINES = 10;
/** The one entry of `asksIn` that stands for every merge. */
export const EVERY_MERGE = "**";

/** GitHub lists no more files of a pull request. */
const MOST_LISTED = 3000;

export function sensitiveIn(
	files: readonly ChangedFile[],
	patterns: readonly string[],
	listed = files,
): readonly string[] {
	const { named, mayMiss } = namedIn(files, patterns, listed);
	const more = mayMiss ? ["(more files than GitHub lists, so perhaps a marked one)"] : [];
	return [...named.map(({ file }) => file.name).slice(0, MOST), ...more];
}

/** What the merge card says of the files that are always asked about, a passage each with the lines that changed. */
export function asksIn(files: readonly ChangedFile[], patterns: readonly string[], listed = files): readonly string[] {
	if (patterns.includes(EVERY_MERGE) || patterns.includes("*")) return [EVERY_MERGE];
	const { named, mayMiss } = namedIn(files, patterns, listed);
	let room = MOST_LINES;
	const passages = named.slice(0, MOST_ASKED).map(({ file, as }) => {
		const lines = (file.patch ?? "").split("\n").filter((line) => /^[+-]/.test(line));
		const shown = lines.slice(0, room);
		room -= shown.length;
		const start = `It changes ${as}, which this repository always asks about${lines.length > 0 ? ":" : "."}`;
		const more = lines.length > shown.length ? [`… and ${lines.length - shown.length} more`] : [];
		return [start, ...shown.map(asShown), ...more].join("\n");
	});
	const others = named.length - passages.length;
	if (others > 0) passages.push(`And ${others} more that this repository always asks about.`);
	const unlisted = "It has more files than GitHub lists, so perhaps one that this repository always asks about.";
	return mayMiss ? [...passages, unlisted] : passages;
}

/** Cut once each character that nobody sees is a sign: that takes more room than the character. */
function asShown(text: string): string {
	return short(withSigns(text));
}

/** A name stands in the card's sentence, which holds no line break. */
function quoted(name: string): string {
	return `\`${asShown(name).replace(/\s+/g, " ")}\``;
}

/** The files that `patterns` mean, by their name or the one they had. `mayMiss`: one may be beyond GitHub's `listed`. */
function namedIn(files: readonly ChangedFile[], patterns: readonly string[], listed: readonly ChangedFile[]) {
	const marks = patterns.map(markOf).filter((mark) => mark !== null);
	const isMarked = (name: string) => marks.some((mark) => mark(name));
	const named = files.flatMap((file) => {
		const { name, previousName } = file;
		if (isMarked(name)) return [{ file, as: quoted(name) }];
		const isMovedAway = previousName !== null && isMarked(previousName);
		return isMovedAway ? [{ file, as: `${quoted(previousName)} (now ${quoted(name)})` }] : [];
	});
	return { named, mayMiss: marks.length > 0 && listed.length >= MOST_LISTED };
}

/** Those of `patterns` that reach none of `names`: a typing mistake, or files that are gone. */
export function reachingNothing(patterns: readonly string[], names: readonly string[]): readonly string[] {
	return patterns.filter((pattern) => {
		const mark = markOf(pattern);
		return mark !== null && !names.some(mark);
	});
}

/** Whether a file is meant by a line, which names a file, a folder with all below it, or many by `*`; `null`: an empty line. */
function markOf(line: string): ((name: string) => boolean) | null {
	const pattern = line
		.trim()
		.toLowerCase()
		.replaceAll("\\", "/")
		.replace(/^(\.?\/)+/, "")
		.replace(/\/+$/, "");
	if (pattern === "") return null;
	const parts = pattern.split("/");
	return (name) => {
		const folders = name.toLowerCase().split("/");
		// Without a folder it is meant wherever it lies.
		const starts = new Set(parts.length > 1 ? [0] : folders.keys());
		return reaches(parts, folders, starts, isSame) || reaches(parts, folders, starts, fits);
	};
}

type Fits = (name: string, part: string) => boolean;

/**
 * Whether `parts` lead from one of `starts` to a folder or file on the way to the end: what lies below is meant, too. All
 * places reached so far go on together, so nothing is ever tried twice, however many stars there are.
 */
function reaches(
	parts: readonly string[],
	folders: readonly string[],
	starts: ReadonlySet<number>,
	meets: Fits,
): boolean {
	let reached = starts;
	for (const part of parts) {
		if (part === "**" && meets === fits) {
			const first = Math.min(...reached);
			reached = new Set([...folders.keys(), folders.length].filter((at) => at >= first));
		} else reached = new Set([...reached].filter((at) => isMet(folders, at, part, meets)).map((at) => at + 1));
		if (reached.size === 0) return false;
	}
	return true;
}

function isMet(folders: readonly string[], at: number, part: string, meets: Fits): boolean {
	const name = folders[at];
	return name !== undefined && meets(name, part);
}

function isSame(name: string, part: string): boolean {
	return name === part;
}

/** `*` stands for any letters of one name. Each piece between two stars is taken where it comes first, which is enough. */
function fits(name: string, part: string): boolean {
	const [start = "", ...rest] = part.split("*");
	const end = rest.pop();
	if (end === undefined) return name === part;
	if (!name.startsWith(start) || !name.endsWith(end) || name.length < start.length + end.length) return false;
	const until = name.length - end.length;
	let at = start.length;
	for (const piece of rest) {
		const found = name.indexOf(piece, at);
		if (found === -1 || found + piece.length > until) return false;
		at = found + piece.length;
	}
	return true;
}
