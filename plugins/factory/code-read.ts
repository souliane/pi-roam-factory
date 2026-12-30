// Reads a factory's code from its files (`code-files.ts`). What it doesn't know, or can't take as it is, is named and left
// out; nothing is guessed. What is wrong with a value, Pi says. Pure.

import { checkValue } from "@earendil-works/pi-roam/v1";
import type { When } from "../loops/contract.ts";
import { type Code, FactoryFile, FORMAT, type LoopCode, MOST, type OwnLoopCode, VERSION } from "./code.ts";
import { type CodeFile, FACTORY_FILE, TEXTS } from "./code-files.ts";
import { Instruction } from "./contract.ts";
import { namesTwice } from "./names-twice.ts";

/** Something in the files that isn't taken. */
export type Problem = {
	/** `factory.json`, or a text's file. */
	readonly file: string;
	/** The value it is about, as a path with dots; `""`: the file itself. */
	readonly where: string;
	readonly what:
		| { readonly kind: "private" | "no-text" | "unused" | "no-zone" | "twice" | "form" }
		/** What Pi says of the value. */
		| { readonly kind: "said"; readonly said: string };
};

/** Why files are no factory's code at all; `why`: what the reader of JSON says. */
export type Refused = {
	readonly kind: "refused";
	readonly refused: "no-factory-file" | "no-json" | "other-file" | "newer";
	readonly why?: string;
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
		return { kind: "refused", refused: "no-json", why: error instanceof Error ? error.message : "" };
	}
	if (!isFields(value) || value.format !== FORMAT || typeof value.version !== "number")
		return { kind: "refused", refused: "other-file" };
	if (value.version > VERSION) return { kind: "refused", refused: "newer" };
	const entries = withSoundLists(withoutNoSkills(value));
	const taken = sound(entries.value);
	if (taken === undefined) return { kind: "refused", refused: "other-file" };
	const said = withTexts(taken.file, files);
	return { kind: "read", code: said.code, problems: [...entries.faults, ...taken.faults, ...said.problems] };
}

type Path = readonly string[];

function at(path: Path, what: Problem["what"]): Problem {
	return { file: FACTORY_FILE, where: path.join("."), what };
}

function isObject(value: unknown): value is object {
	return typeof value === "object" && value !== null;
}

function isFields(value: unknown): value is Readonly<Record<string, unknown>> {
	return isObject(value) && !Array.isArray(value);
}

/**
 * Earlier versions named skills and their sets in every file, also where there were none: those go without a word. One
 * with something in it is named, as any field this version doesn't know.
 */
function withoutNoSkills({
	skillSets,
	steps,
	...file
}: Readonly<Record<string, unknown>>): Readonly<Record<string, unknown>> {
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

/** The lists of which each entry is looked at by itself: so each fault is told, by the entry's name or its place in the file. */
const LISTS = ["ownLoops", "repositories"] as const;

function withSoundLists(value: Readonly<Record<string, unknown>>) {
	const faults: Problem[] = [];
	const left: Record<string, unknown> = { ...value };
	for (const list of LISTS) {
		const entries = left[list];
		if (!Array.isArray(entries)) continue;
		if (entries.length > MOST[list]) {
			// Left out whole, and not shortened by its faults.
			faults.push(at([list], { kind: "said", said: `expected at most ${MOST[list]} entries` }));
			delete left[list];
			continue;
		}
		left[list] = entries.flatMap((entry: unknown, index): readonly unknown[] => {
			const own = sound({ format: FORMAT, version: VERSION, [list]: [entry] }, index + 1);
			faults.push(...(own?.faults ?? []));
			return own?.file[list] ?? [];
		});
	}
	return { value: left, faults };
}

/** What is one thing in these parts is taken or left whole. */
const WHOLE: ReadonlySet<string> = new Set(["settings", "repositories"]);

/**
 * `value` without what is at fault, a whole field each: half a list of days is not what somebody meant. Taking a field
 * out may leave what is around it without something it needs: then that goes too. `place`: of the one entry in its list.
 */
function sound(
	value: Readonly<Record<string, unknown>>,
	place = 0,
): { readonly file: FactoryFile; readonly faults: readonly Problem[] } | undefined {
	const left = structuredClone(value);
	const faults: Problem[] = [];
	let taken: string | undefined;
	for (let why = checkValue(FactoryFile, left); why !== undefined; why = checkValue(FactoryFile, left)) {
		// A name may hold anything, also what stands between two names: Pi writes that in signs of its own.
		const [, where = "", said = ""] = /^\/(.*): (unknown field|missing|expected .*)$/s.exec(why) ?? [];
		const path = where.split("/").map((step) => step.replaceAll("~1", "/").replaceAll("~0", "~"));
		// What is missing only since it was taken out just now was told already.
		if (where !== taken) faults.push(at(called(left, path, place), wordsFor(where, said)));
		const depth = WHOLE.has(path[0] ?? "") ? 2 : 3;
		taken = where.split("/").slice(0, depth).join("/");
		if (!takeOut(left, path.slice(0, depth))) return undefined;
	}
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: nothing is at fault any more, so it is one
	return { file: left as FactoryFile, faults };
}

/** Of several values that may stand somewhere Pi names the first alone, and a pattern says nothing to a person. */
function wordsFor(place: string, said: string): Problem["what"] {
	// Version 0.0.2 wrote them into the file when a person said so.
	if (place === "settings/privateWords") return { kind: "private" };
	return /^expected ("|to match)/.test(said) ? { kind: "form" } : { kind: "said", said };
}

/** `path` as a person counts, with an entry's name where it has one, else its `place` in the file. */
function called(from: object, path: readonly string[], place: number): Path {
	let inside: unknown = from;
	return path.map((step, depth) => {
		const around = inside;
		inside = isObject(around) ? Reflect.get(around, step) : undefined;
		if (!Array.isArray(around)) return step;
		const name = isFields(inside) ? inside.name : inside;
		if (depth > 1) return String(Number(step) + 1);
		return typeof name === "string" ? `“${name}”` : String(place);
	});
}

/** Takes out what stands at `path`; where nothing does, what lacks it. `false`: there is nothing to take out. */
function takeOut(from: object, path: readonly string[]): boolean {
	const last = path.at(-1) ?? "";
	const around = path
		.slice(0, -1)
		.reduce<unknown>((inside, step) => (isObject(inside) ? Reflect.get(inside, step) : undefined), from);
	if (!isObject(around) || !Object.hasOwn(around, last)) return path.length > 1 && takeOut(from, path.slice(0, -1));
	if (Array.isArray(around)) around.splice(Number(last), 1);
	else Reflect.deleteProperty(around, last);
	return true;
}

/** What `file` says, with the texts it names. */
function withTexts(file: FactoryFile, files: readonly CodeFile[]): Pick<Read, "code" | "problems"> {
	const texts = new Texts(files);
	const loops = loopsIn(file.loops ?? {}, texts);
	const own = file.ownLoops === undefined ? undefined : ownLoopsIn(file.ownLoops, texts);
	const unused = texts.unused().map((path): Problem => ({ file: path, where: "", what: { kind: "unused" } }));
	return {
		code: {
			settings: file.settings ?? {},
			...(file.steps === undefined ? {} : { steps: file.steps }),
			loops: loops.found,
			...(own === undefined ? {} : { ownLoops: own.found }),
			// A list the file doesn't have stays left out.
			...(file.repositories === undefined ? {} : { repositories: file.repositories }),
		},
		problems: [...loops.problems, ...(own?.problems ?? []), ...unused],
	};
}

type Found<T> = { readonly found: T; readonly problems: readonly Problem[] };

function loopsIn(loops: NonNullable<FactoryFile["loops"]>, texts: Texts): Found<Code["loops"]> {
	const problems: Problem[] = [];
	const found = Object.entries(loops).map(([loop, { text, ...others }]): readonly [string, LoopCode] => {
		if (text === undefined) return [loop, others];
		const said = text === null ? null : texts.read(text);
		if (said?.kind !== "fault") return [loop, { ...others, text: said?.text ?? null }];
		problems.push(at(["loops", loop, "text"], said.fault));
		return [loop, others];
	});
	return { found: Object.fromEntries(found), problems };
}

function ownLoopsIn(loops: NonNullable<FactoryFile["ownLoops"]>, texts: Texts): Found<readonly OwnLoopCode[]> {
	const problems: Problem[] = [];
	const inLoop = ({ name }: { readonly name: string }, field: string): Path => ["ownLoops", `“${name}”`, field];
	const found = loops.flatMap((loop): OwnLoopCode[] => {
		const said = texts.read(loop.text);
		if (!hasZone(loop.when)) problems.push(at(inLoop(loop, "when"), { kind: "no-zone" }));
		else if (said.kind === "text") return [{ ...loop, text: said.text }];
		else problems.push(at(inLoop(loop, "text"), said.fault));
		return [];
	});
	const twice = new Set(namesTwice(found.map(({ name }) => name)));
	return {
		found: found.filter(({ name }) => !twice.has(name)),
		problems: [...problems, ...[...twice].map((name) => at(inLoop({ name }, "name"), { kind: "twice" }))],
	};
}

/** The files with texts. Files a person picked one by one have lost their folder: then the name alone counts. */
class Texts {
	readonly #files: readonly CodeFile[];
	readonly #read = new Set<CodeFile>();

	constructor(files: readonly CodeFile[]) {
		this.#files = files.filter(({ path }) => path.endsWith(".md"));
	}

	read(
		path: string,
	): { readonly kind: "text"; readonly text: string } | { readonly kind: "fault"; readonly fault: Problem["what"] } {
		const file =
			this.#files.find((each) => each.path === path || each.path.endsWith(`/${path}`)) ??
			this.#files.find((each) => each.path === baseName(path));
		if (file === undefined) return { kind: "fault", fault: { kind: "no-text" } };
		this.#read.add(file);
		const text = file.text.replaceAll("\r\n", "\n").trimEnd();
		const why = checkValue(Instruction, text);
		if (why === undefined) return { kind: "text", text };
		return { kind: "fault", fault: { kind: "said", said: why.replace(/^\S*: /, "") } };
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
