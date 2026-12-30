// Reads a factory's code from its files (`code-files.ts`). What it doesn't know, or can't take as it is, is named with
// its line and left out; nothing is guessed. Pure.

import type { When } from "../loops/contract.ts";
import { faultsOf, isFields, type Path, type Wanted } from "./check-shape.ts";
import { type Code, FactoryFile, FORMAT, type LoopCode, type OwnLoopCode, VERSION } from "./code.ts";
import { type CodeFile, FACTORY_FILE, TEXTS } from "./code-files.ts";
import { Instruction } from "./contract.ts";
import { lineOfError, linesOf } from "./json-lines.ts";
import { namesTwice } from "./names-twice.ts";

/** Something in the files that isn't taken. */
export type Problem = {
	/** `factory.json`, or a text's file. */
	readonly file: string;
	/** `null`: the file as a whole. */
	readonly line: number | null;
	/** The value it is about, as a path with dots; `""`: the file itself. */
	readonly where: string;
	readonly what:
		| { readonly kind: "unknown" | "private" | "no-text" | "unused" | "no-zone" | "twice" }
		| { readonly kind: "missing"; readonly field: string }
		| { readonly kind: "wrong"; readonly wanted: Wanted };
};

/** Why files are no factory's code at all; `line`: where the JSON breaks. */
export type Refused = {
	readonly kind: "refused";
	readonly refused: "no-factory-file" | "no-json" | "other-file" | "newer";
	readonly line?: number | undefined;
};

/** What files say. */
export type Read = {
	readonly kind: "read";
	readonly code: Code;
	readonly problems: readonly Problem[];
};

/** Reads the code in `files`, wherever `factory.json` is among them. */
export function readCode(files: readonly CodeFile[]): Read | Refused {
	const main = files.find(({ path }) => baseName(path) === FACTORY_FILE);
	if (main === undefined) return { kind: "refused", refused: "no-factory-file" };
	let value: unknown;
	try {
		value = JSON.parse(main.text);
	} catch (error) {
		return { kind: "refused", refused: "no-json", line: lineOfError(main.text, error) };
	}
	if (!isFields(value) || value.format !== FORMAT || typeof value.version !== "number")
		return { kind: "refused", refused: "other-file" };
	if (value.version > VERSION) return { kind: "refused", refused: "newer" };
	const line = linesOf(main.text);
	const at = (path: Path, what: Problem["what"]): Problem => ({
		file: FACTORY_FILE,
		line: line(path),
		where: path.map((step) => (typeof step === "number" ? step + 1 : step)).join("."),
		what,
	});
	const read = withoutNoSkills(value);
	const faults = faultsOf(FactoryFile, read);
	const file = sound(read);
	const said = withTexts(file, files, at);
	return {
		kind: "read",
		code: said.code,
		problems: [
			...faults.map(({ path, ...what }) => at(path, isPrivate(path) ? { kind: "private" } : what)),
			...said.problems,
		],
	};
}

/**
 * Earlier versions named skills and their sets in every file, also where there were none: those go without a word. One
 * with something in it is named, as any field this version doesn't know.
 */
function withoutNoSkills({ skillSets, steps, ...file }: Readonly<Record<string, unknown>>): object {
	const isNone = (value: unknown) => (Array.isArray(value) ? value.length === 0 : (value ?? null) === null);
	const ofStep = (step: unknown) => {
		if (!(isFields(step) && isNone(step.skills))) return step;
		const { skills: _none, ...others } = step;
		return others;
	};
	const kept = isFields(steps)
		? Object.fromEntries(Object.entries(steps).map(([name, step]) => [name, ofStep(step)]))
		: steps;
	return {
		...file,
		...(isNone(skillSets) ? {} : { skillSets }),
		...(steps === undefined ? {} : { steps: kept }),
	};
}

/** Version 0.0.2 wrote them into the file when a person said so. */
function isPrivate([part, name]: Path): boolean {
	return part === "settings" && name === "privateWords";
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
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: nothing is at fault any more, so it is one
	return paths.length === 0 ? (value as Left) : sound(paths.reduce(without, value));
}

/** What is one thing in these parts is taken or left whole. */
const WHOLE: ReadonlySet<string> = new Set(["settings", "repositories"]);

/** The way to the field of a setting or a loop that `path` leads to or into. */
function fieldOf(path: Path): Path {
	const [part] = path;
	return path.slice(0, typeof part === "string" && WHOLE.has(part) ? 2 : 3);
}

/** `paths` once each, without those inside another one. */
function outermost(paths: readonly Path[]): Path[] {
	const byKey = new Map(paths.map((path) => [path.map((step) => `${step}/`).join(""), path]));
	const keys = [...byKey.keys()];
	return [...byKey].flatMap(([key, path]) =>
		keys.some((other) => other !== key && key.startsWith(other)) ? [] : [path],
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
function withTexts(file: Left, files: readonly CodeFile[], at: At): Pick<Read, "code" | "problems"> {
	const texts = new Texts(files);
	const loops = loopsIn(file.loops ?? {}, texts, at);
	const own = file.ownLoops === undefined ? undefined : ownLoopsIn(file.ownLoops, texts, at);
	const unused = texts
		.unused()
		.map((path): Problem => ({ file: path, line: null, where: "", what: { kind: "unused" } }));
	return {
		code: {
			settings: file.settings ?? {},
			...(file.steps === undefined ? {} : { steps: file.steps }),
			loops: loops.found,
			...(own === undefined ? {} : { ownLoops: own.found }),
			// A list the file doesn't have stays left out.
			...(file.repositories === undefined ? {} : { repositories: filled(file.repositories) }),
		},
		problems: [...loops.problems, ...(own?.problems ?? []), ...unused],
	};
}

/** A list without its empty places. */
function filled<T>(list: readonly (T | undefined)[]): readonly T[] {
	return list.filter((each): each is T & {} => each !== undefined);
}

type Found<T> = { readonly found: T; readonly problems: readonly Problem[] };

function loopsIn(loops: NonNullable<Left["loops"]>, texts: Texts, at: At): Found<Code["loops"]> {
	const problems: Problem[] = [];
	const found = Object.entries(loops).map(([loop, { text, ...others }]): readonly [string, LoopCode] => {
		if (text === undefined) return [loop, others];
		const said = text === null ? null : texts.read(text);
		if (said === null || typeof said === "string") return [loop, { ...others, text: said }];
		problems.push(at(["loops", loop, "text"], said));
		return [loop, others];
	});
	return { found: Object.fromEntries(found), problems };
}

function ownLoopsIn(loops: NonNullable<Left["ownLoops"]>, texts: Texts, at: At): Found<readonly OwnLoopCode[]> {
	const problems: Problem[] = [];
	const found = loops.flatMap((loop, index): { readonly index: number; readonly loop: OwnLoopCode }[] => {
		if (loop === undefined) return [];
		const said = texts.read(loop.text);
		if (!hasZone(loop.when)) problems.push(at(["ownLoops", index, "when"], { kind: "no-zone" }));
		else if (typeof said === "string") return [{ index, loop: { ...loop, text: said } }];
		else problems.push(at(["ownLoops", index, "text"], said));
		return [];
	});
	const twice = new Set(namesTwice(found.map(({ loop }) => loop.name)));
	const isTwice = ({ loop }: (typeof found)[number]) => twice.has(loop.name);
	return {
		found: found.filter((each) => !isTwice(each)).map(({ loop }) => loop),
		problems: [
			...problems,
			...found.filter(isTwice).map(({ index }) => at(["ownLoops", index, "name"], { kind: "twice" })),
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
	// biome-ignore lint/plugin: that it throws is the answer: nobody knows this zone
	try {
		return new Intl.DateTimeFormat("en", { timeZone: when.zone }).resolvedOptions().timeZone !== "";
	} catch {
		return false;
	}
}

function baseName(path: string): string {
	return path.slice(path.lastIndexOf("/") + 1);
}
