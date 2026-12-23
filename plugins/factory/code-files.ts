// A factory's code as files: `factory.json`, and a Markdown file for each text that isn't the shipped one. Pure.

import { type Code, FORMAT, type LoopName, VERSION } from "./code.ts";
import { withoutSkills } from "./code-skills.ts";
import { LOOPS } from "./contract.ts";

/** A file with its path below the folder that holds the code. */
export type CodeFile = { readonly path: string; readonly text: string };

/** The file all others are named in. */
export const FACTORY_FILE = "factory.json";

/** Where the texts are. */
export const TEXTS = "loops/";

const FILE_NAMES: Record<LoopName, string> = { code: "coding", review: "reviewing", ship: "shipping" };

/** What a person may add to the files; without it a factory's code says nothing about them. */
export type Extras = { readonly repositories: boolean; readonly privateWords: boolean };

/** `code` with only those extras a person asked for. */
export function shared(code: Code, extras: Extras): Code {
	const { privateWords: _words, ...settings } = code.settings;
	const { repositories: _names, ...others } = withoutSkills(code);
	return {
		...(extras.repositories ? code : others),
		settings: extras.privateWords ? code.settings : settings,
	};
}

/** How a repository writes its files already. */
export type Layout = {
	/** The file of each text, by the name of its loop (`textKey`). */
	readonly paths: ReadonlyMap<string, string>;
	readonly indent: string;
};

const NEW_LAYOUT: Layout = { paths: new Map(), indent: "\t" };

/** The key of a loop's text in a layout: a loop of one's own may be called as one the engine knows. */
export function textKey(kind: "loop" | "own", name: string): string {
	return `${kind} ${name}`;
}

/** `code` as its files, `factory.json` first; what `layout` knows keeps its name. */
export function filesOf(
	{ settings, steps, loops, ownLoops, repositories, skillSets, skillFits }: Code,
	{ paths, indent }: Layout = NEW_LAYOUT,
): CodeFile[] {
	const texts: CodeFile[] = [];
	const taken = new Set<string>([...Object.values(FILE_NAMES).map(pathOf), ...paths.values()]);
	/** Several loops may share a file, as long as they say the same. */
	const put = (name: string, known: string | undefined, said: string) => {
		const text = `${said.trimEnd()}\n`;
		const shares = texts.find(({ path }) => path === known);
		if (known !== undefined && shares?.text === text) return known;
		const path = known === undefined || shares !== undefined ? freePath(name, taken) : known;
		texts.push({ path, text });
		return path;
	};
	const named = LOOPS.flatMap((loop) => {
		const code = loops[loop];
		if (code === undefined) return [];
		const { text, ...others } = code;
		const file =
			text === undefined
				? {}
				: {
						text:
							text === null
								? null
								: put(loop, paths.get(textKey("loop", loop)) ?? pathOf(FILE_NAMES[loop]), text),
					};
		return [[loop, { ...others, ...file }] as const];
	});
	const own = ownLoops?.map(({ text, ...others }) => ({
		...others,
		text: put(others.name, paths.get(textKey("own", others.name)), text),
	}));
	const file = {
		format: FORMAT,
		version: VERSION,
		settings,
		steps,
		loops: Object.fromEntries(named),
		ownLoops: own,
		repositories,
		skillSets,
		skillFits,
	};
	return [{ path: FACTORY_FILE, text: `${JSON.stringify(file, null, indent)}\n` }, ...texts];
}

function pathOf(name: string): string {
	return `${TEXTS}${name}.md`;
}

/** A file for a loop called `name`, not `taken` yet: plain letters, so that it is one on every machine. */
function freePath(name: string, taken: Set<string>): string {
	const plain =
		name
			.normalize("NFKD")
			.toLowerCase()
			.replace(/\p{M}/gu, "")
			.replace(/[^a-z0-9]+/g, "-")
			.replace(/^-+|-+$/g, "") || "loop";
	let free = pathOf(plain);
	for (let count = 2; taken.has(free); count += 1) free = pathOf(`${plain}-${count}`);
	taken.add(free);
	return free;
}

/** The private words that stand in what the files say, which goes in as it is. */
export function wordsInside(files: readonly CodeFile[], words: readonly string[]): string[] {
	const all = files.map(({ text }) => text.toLowerCase());
	return words.filter((word) => all.some((text) => text.includes(word.toLowerCase())));
}
