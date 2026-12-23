// The head of a SKILL.md: its name, what it is for, and which other skills it needs. Read strictly: a head that another
// reader would understand in another way, or not at all, is a fault that is named, never a skill that is quietly missing.
// Of YAML it knows what such heads use: plain, quoted and block values, and lists. Pure.

export type Head = {
	readonly kind: "head";
	readonly name: string;
	readonly description: string;
	/** The names of the skills it needs, in its order. */
	readonly requires: readonly string[];
};

/** What is wrong, in a sentence; `line`: where in the file. */
export type HeadFault = { readonly kind: "fault"; readonly line: number; readonly text: string };

const KEY = /^([A-Za-z0-9_-]+):(?:[ \t]+(.*?))?[ \t]*$/;
const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Characters nobody sees, which could tell an agent something a person doesn't read: directions, tags, no width. */
const HIDDEN = /[\u200B\u200E\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF\u{E0000}-\u{E007F}]/u;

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
	const hidden = lines.findIndex((line) => HIDDEN.test(line));
	if (hidden >= 0) throw new Fault(hidden + 1, "it has characters that nobody can see");
	const end = lines.indexOf("---", 1);
	if (lines[0] !== "---" || end < 0) throw new Fault(1, "it has no head between two lines of ---");
	const fields = fieldsOf(lines.slice(1, end));
	checkAll([...fields.values()]);
	const name = textOf(fields.get("name")) || folder;
	if (!NAME.test(name)) throw new Fault(fields.get("name")?.line ?? 1, `“${name}” is no name for a skill`);
	const description = textOf(fields.get("description"));
	if (description === "") throw new Fault(fields.get("description")?.line ?? 1, "it has no description");
	return { kind: "head", name, description, requires: listOf(fields.get("requires")) };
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
function scalar(value: string, line: number): string {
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

function listOf(field: Field | undefined): readonly string[] {
	if (field === undefined) return [];
	const { line, first, under } = field;
	const inline = /^\[(.*)\]$/.exec(first)?.[1];
	const items =
		inline === undefined
			? under.filter((each) => each.trim() !== "").map((each) => /^\s*- +(.+)$/.exec(each)?.[1] ?? "")
			: inline.split(",").filter((each) => each.trim() !== "");
	const names = items.map((each) => scalar(each.trim(), line));
	if ((inline === undefined && first !== "") || names.some((name) => !NAME.test(name)))
		throw new Fault(line, "requires isn't a list of skills' names");
	return names;
}
