// Reads a factory's code from its files (`code-files.ts`). What it doesn't know, or can't take as it is, is named with
// its line and left out; nothing is guessed. Pure.

import { faultsOf, isFields, type Path, type Wanted } from "./check-shape.ts";
import { type Code, FactoryFile, FORMAT, type LoopCode, type OwnLoopCode, VERSION } from "./code.ts";
import { namesTwice } from "./code-difference.ts";
import { type CodeFile, FACTORY_FILE, TEXTS } from "./code-files.ts";
import { Instruction } from "./contract.ts";
import { lineOfError, linesOf } from "./json-lines.ts";
import type { When } from "./own-loops.ts";

/** Something in the files that isn't taken. */
export type Problem = {
	/** `factory.json`, or a text's file. */
	readonly file: string;
	/** `null`: the file as a whole. */
	readonly line: number | null;
	/** The value it is about, as a path with dots; `""`: the file itself. */
	readonly where: string;
	readonly what:
		| { readonly kind: "unknown" | "no-text" | "unused" | "no-zone" | "twice" }
		| { readonly kind: "missing"; readonly field: string }
		| { readonly kind: "wrong"; readonly wanted: Wanted };
};

/** Why files are no factory's code at all; `line`: where the JSON breaks. */
export type Refused = {
	readonly refused: "no-factory-file" | "no-json" | "other-file" | "newer";
	readonly line?: number | undefined;
};

/** What files say. */
export type Read = { readonly code: Code; readonly problems: readonly Problem[] };

/** Reads the code in `files`, wherever `factory.json` is among them. */
export function readCode(files: readonly CodeFile[]): Read | Refused {
	const main = files.find(({ path }) => baseName(path) === FACTORY_FILE);
	if (main === undefined) return { refused: "no-factory-file" };
	let value: unknown;
	try {
		value = JSON.parse(main.text);
	} catch (error) {
		return { refused: "no-json", line: lineOfError(main.text, error) };
	}
	if (!isFields(value) || value.format !== FORMAT || typeof value.version !== "number")
		return { refused: "other-file" };
	if (value.version > VERSION) return { refused: "newer" };
	const line = linesOf(main.text);
	const at = (path: Path, what: Problem["what"]): Problem => ({
		file: FACTORY_FILE,
		line: line(path),
		where: path.map((step) => (typeof step === "number" ? step + 1 : step)).join("."),
		what,
	});
	const faults = faultsOf(FactoryFile, value);
	const said = withTexts(sound(value), files, at);
	return { code: said.code, problems: [...faults.map(({ path, ...what }) => at(path, what)), ...said.problems] };
}

/** What is left of `factory.json`: a place in a list whose entry was taken out stays empty, so the others keep theirs. */
type Left = Omit<FactoryFile, "ownLoops" | "repositories"> & {
	readonly ownLoops?: readonly (NonNullable<FactoryFile["ownLoops"]>[number] | undefined)[];
	readonly repositories?: readonly (string | undefined)[];
};

/**
 * `value` without what is at fault, a whole field each: half a list of days is not what somebody meant. Taking a field
 * out may leave what is around it without something it needs: then that goes too.
 */
function sound(value: unknown): Left {
	const paths = outermost(faultsOf(FactoryFile, value).map(({ path }) => fieldOf(path)));
	// Nothing at fault. Cast: so it is one.
	return paths.length === 0 ? (value as Left) : sound(paths.reduce(without, value));
}

/** The way to the field of a setting or a loop that `path` leads to or into. */
function fieldOf(path: Path): Path {
	return path.slice(0, path[0] === "loops" || path[0] === "ownLoops" ? 3 : 2);
}

/** `paths` once each, without those inside another one. */
function outermost(paths: readonly Path[]): Path[] {
	const keys = paths.map((path) => path.map((step) => `${step}/`).join(""));
	return paths.filter(
		(_path, index) =>
			keys.indexOf(keys[index]!) === index &&
			!keys.some((key) => key !== keys[index] && keys[index]!.startsWith(key)),
	);
}

/** `value` without what stands at a path that is there. */
function without(value: unknown, [step, ...rest]: Path): unknown {
	if (step === undefined) return { format: FORMAT, version: VERSION };
	if (Array.isArray(value)) {
		const list: readonly unknown[] = value;
		return list.map((each, index) => {
			if (index !== step) return each;
			return rest.length === 0 ? undefined : without(each, rest);
		});
	}
	if (!isFields(value) || !Object.hasOwn(value, step)) throw new Error(`There is no ${step} to take out.`);
	const { [step]: inside, ...others } = value;
	return rest.length === 0 ? others : { ...others, [step]: without(inside, rest) };
}

type At = (path: Path, what: Problem["what"]) => Problem;

/** What `file` says, with the texts it names. */
function withTexts(file: Left, files: readonly CodeFile[], at: At): Read {
	const texts = new Texts(files);
	const problems: Problem[] = [];
	const loops = Object.entries(file.loops ?? {}).map(([loop, { text, ...others }]): readonly [string, LoopCode] => {
		if (text === undefined || text === null) return [loop, text === null ? { ...others, text } : others];
		const said = texts.read(text);
		if (typeof said === "string") return [loop, { ...others, text: said }];
		problems.push(at(["loops", loop, "text"], said));
		return [loop, others];
	});
	const own = (file.ownLoops ?? []).flatMap((loop, index): OwnLoopCode[] => {
		if (loop === undefined) return [];
		const said = texts.read(loop.text);
		if (!hasZone(loop.when)) problems.push(at(["ownLoops", index, "when"], { kind: "no-zone" }));
		else if (typeof said === "string") return [{ ...loop, text: said }];
		else problems.push(at(["ownLoops", index, "text"], said));
		return [];
	});
	const twice = new Set(namesTwice(own));
	for (const [index, loop] of (file.ownLoops ?? []).entries())
		if (loop !== undefined && twice.has(loop.name)) problems.push(at(["ownLoops", index, "name"], { kind: "twice" }));
	return {
		code: {
			settings: file.settings ?? {},
			loops: Object.fromEntries(loops),
			...(file.ownLoops === undefined ? {} : { ownLoops: own.filter(({ name }) => !twice.has(name)) }),
			...(file.repositories === undefined
				? {}
				: { repositories: file.repositories.filter((name) => name !== undefined) }),
		},
		problems: [
			...problems,
			...texts.unused().map((path) => ({ file: path, line: null, where: "", what: { kind: "unused" } }) as const),
		],
	};
}

/** The files with texts. Files a person picked one by one have lost their folder: then the name alone counts. */
class Texts {
	readonly #files: readonly CodeFile[];
	readonly #read = new Set<CodeFile>();

	constructor(files: readonly CodeFile[]) {
		this.#files = files.filter(({ path }) => path.endsWith(".md"));
	}

	read(path: string): string | Problem["what"] {
		const file =
			this.#files.find((each) => each.path === path || each.path.endsWith(`/${path}`)) ??
			this.#files.find((each) => each.path === baseName(path));
		if (file === undefined) return { kind: "no-text" };
		this.#read.add(file);
		const text = file.text.replaceAll("\r\n", "\n").trimEnd();
		const [fault] = faultsOf(Instruction, text);
		return fault?.kind === "wrong" ? { kind: "wrong", wanted: fault.wanted } : text;
	}

	/** Those in the folder of the texts that nobody named. */
	unused(): string[] {
		return this.#files
			.filter((file) => !this.#read.has(file) && `/${file.path}`.includes(`/${TEXTS}`))
			.map(({ path }) => path);
	}
}

function hasZone(when: When): boolean {
	if (when.kind === "every") return true;
	try {
		new Intl.DateTimeFormat("en", { timeZone: when.zone });
		return true;
	} catch {
		return false;
	}
}

function baseName(path: string): string {
	return path.slice(path.lastIndexOf("/") + 1);
}
