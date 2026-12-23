// The head of a SKILL.md: its name, what it is for, which other skills it needs, and which files call for it. Read strictly: a head that another
// reader would understand in another way, or not at all, is a fault that is named, never a skill that is quietly missing.
// Of YAML it knows what such heads use: plain, quoted and block values, and lists. Pure.

import { holdsUnseen } from "./marks.ts";

export type Head = {
	readonly kind: "head";
	readonly name: string;
	readonly description: string;
	/** The names of the skills it needs, in its order. */
	readonly requires: readonly string[];
	/** An agent has to read it in a repository with a file that one of these names; none: it is only offered. */
	readonly paths: readonly string[];
};

/** What is wrong, in a sentence; `line`: where in the file. */
export type HeadFault = { readonly kind: "fault"; readonly line: number; readonly text: string };

const KEY = /^([A-Za-z0-9_-]+):(?:[ \t]+(.*?))?[ \t]*$/;
/** A file or a pattern of some, from the top of the repository; without a slash: at any depth. */
const PATH = /^(?!(.*\/)?\.\.(\/|$))[^:\s/!\\][^:\s\\]{0,199}$/;
const GROUP = /\{[^{}]*\}/g;
const PATHS_MOST = 100;
/** Far more than any has. Whoever wrote it, nobody has said yes to it yet when it is read. */
const HEAD_MOST = 10_000;
const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;

type Field = { readonly line: number; readonly first: string; readonly under: readonly string[] };

class Fault extends Error {
	readonly line: number;
	constructor(line: number, text: string) {
		super(text);
		this.line = line;
	}
}

/** The head of `text`, the SKILL.md in `folder`. */
export function headOf(text: string, folder: string): Head | HeadFault {
	try {
		return read(text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n"), folder);
	} catch (error) {
		if (!(error instanceof Fault)) throw error;
		return { kind: "fault", line: error.line, text: error.message };
	}
}

function read(text: string, folder: string): Head {
	const lines = text.split("\n");
	const hidden = lines.findIndex(holdsUnseen);
	if (hidden >= 0) throw new Fault(hidden + 1, "it has characters that nobody can see");
	const end = lines.indexOf("---", 1);
	if (lines[0] !== "---" || end < 0) throw new Fault(1, "it has no head between two lines of ---");
	const head = lines.slice(1, end);
	if (head.join("\n").length > HEAD_MOST) throw new Fault(1, `its head has more than ${HEAD_MOST} characters`);
	const fields = fieldsOf(head);
	checkAll([...fields.values()]);
	const name = textOf(fields.get("name")) || folder;
	if (!NAME.test(name)) throw new Fault(fields.get("name")?.line ?? 1, `“${name}” is no name for a skill`);
	const description = textOf(fields.get("description"));
	if (description === "") throw new Fault(fields.get("description")?.line ?? 1, "it has no description");
	return {
		kind: "head",
		name,
		description,
		requires: namesOf(fields.get("requires")),
		paths: pathsOf(fields.get("paths")),
	};
}

/** Also those nobody asks for here: another reader refuses the whole head for one of them. */
function checkAll(fields: readonly Field[]): void {
	for (const field of fields) if (!/^([[{].*)?$/.test(field.first)) textOf(field);
}

type Open = { readonly key: string; readonly line: number; readonly first: string; readonly under: string[] };

function fieldsOf(lines: readonly string[]): ReadonlyMap<string, Field> {
	const fields = new Map<string, Field>();
	let last: Open | undefined;
	// The first line of the file is the one with ---.
	for (const [index, text] of lines.entries()) {
		if (belongsTo(last, text)) last?.under.push(text);
		else if (!text.startsWith("#")) {
			last = opened(text, index + 2);
			if (fields.has(last.key)) throw new Fault(last.line, `${last.key} stands there twice`);
			fields.set(last.key, last);
		}
	}
	return fields;
}

/** Whether a line goes on with the field above it. */
function belongsTo(field: Open | undefined, text: string): boolean {
	return /^(\s|$)/.test(text) || (text.startsWith("- ") && field?.first === "");
}

function opened(text: string, line: number): Open {
	const [, key, first = ""] = KEY.exec(text) ?? [];
	if (key === undefined) throw new Fault(line, "this line isn't “name: value”");
	return { key, line, first, under: [] };
}

function textOf(field: Field | undefined): string {
	if (field === undefined) return "";
	const { line, first, under } = field;
	if (/^[|>][+-]?$/.test(first)) return joined(first.startsWith("|") ? "\n" : " ", under);
	return scalar([first, ...under.map((each) => each.trim())].join(" ").trim(), line);
}

function joined(by: string, lines: readonly string[]): string {
	return lines
		.map((line) => line.trim())
		.join(by)
		.trim();
}

/** A value in one piece. Unquoted, it may hold nothing that means something else to YAML. */
function scalar(text: string, line: number): string {
	const value = text.replace(/^("[^"\\]*"|'[^']*')\s+#.*$/, "$1");
	const quote = value[0];
	if (quote === '"' || quote === "'") return unquoted(value, quote, line);
	if (/:(\s|$)/.test(value)) throw new Fault(line, "a colon stands in it without quotes around the whole");
	if (/^[[\]{}&*!|>%@`,?]/.test(value))
		throw new Fault(line, `it begins with ${quote} without quotes around the whole`);
	return value.replace(/\s+#.*$/, "");
}

function unquoted(value: string, quote: string, line: number): string {
	const inner = value.slice(1, -1);
	const isWhole = value.length > 1 && value.endsWith(quote);
	const isPlain = quote === "'" ? !/(^|[^'])'('')*([^']|$)/.test(inner) : /^([^"\\]|\\["\\/nt])*$/.test(inner);
	if (!(isWhole && isPlain)) throw new Fault(line, "its quotes don't close where it ends");
	return quote === "'" ? inner.replaceAll("''", "'") : String(JSON.parse(value));
}

/** The entries of a list, under the name or in brackets; `undefined`: it is none. */
function entriesOf({ line, first, under }: Field): readonly string[] | undefined {
	const inline = /^\[(.*)\]$/.exec(first)?.[1];
	if (inline === undefined && first !== "") return undefined;
	const items =
		inline === undefined
			? under.filter((each) => !/^\s*(#|$)/.test(each)).map((each) => /^\s*- +(.+)$/.exec(each)?.[1] ?? "")
			: parted(inline);
	return items.map((each) => scalar(each.trim(), line));
}

/** `text` at its commas, but for those in quotes or braces. */
function parted(text: string): readonly string[] {
	return (text.match(/("[^"]*"|'[^']*'|\{[^}]*\}|[^,])+/g) ?? []).filter((each) => each.trim() !== "");
}

function namesOf(field: Field | undefined): readonly string[] {
	if (field === undefined) return [];
	const names = entriesOf(field);
	if (names === undefined || names.some((name) => !NAME.test(name)))
		throw new Fault(field.line, "requires isn't a list of skills' names");
	return names;
}

/** As Claude Code reads them: a list, or one text with commas; `*.{ts,tsx}` stands for two. */
function pathsOf(field: Field | undefined): readonly string[] {
	if (field === undefined) return [];
	const said = (entriesOf(field) ?? parted(textOf(field))).map((each) => each.trim());
	// Counted before anything is spelled out, and looked at after it: `{,a}/b` stands for `/b`, too.
	const isTooMany = said.reduce((sum, path) => sum + countOf(path), 0) > PATHS_MOST;
	const paths = isTooMany ? [] : said.flatMap(spelledOut);
	if (isTooMany || paths.some((path) => !PATH.test(path) || /[{}]/.test(path)))
		throw new Fault(field.line, `paths isn't a list of at most ${PATHS_MOST} files or patterns, such as "**/*.py"`);
	return paths;
}

/** How many `path` stands for, before anything is spelled out: a few groups in a row can stand for millions. */
function countOf(path: string): number {
	return (path.match(GROUP) ?? []).reduce((count, group) => count * group.split(",").length, 1);
}

function spelledOut(path: string): readonly string[] {
	const [, before = "", group, after = ""] = /^([^{]*)\{([^{}]*)\}(.*)$/.exec(path) ?? [];
	return group === undefined ? [path] : group.split(",").flatMap((each) => spelledOut(`${before}${each}${after}`));
}
