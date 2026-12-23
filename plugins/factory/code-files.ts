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

/** `code` without the names of the repositories, and without the skills, whose sets are repositories too. */
export function withoutNames(code: Code): Code {
	const { repositories: _names, ...others } = withoutSkills(code);
	return others;
}

/** `code` as its files, `factory.json` first. */
export function filesOf({ settings, steps, loops, ownLoops, repositories, skillSets }: Code): CodeFile[] {
	const texts: CodeFile[] = [];
	const taken = new Set<string>(Object.values(FILE_NAMES).map(pathOf));
	const put = (path: string, said: string) => {
		texts.push({ path, text: `${said.trimEnd()}\n` });
		return path;
	};
	const named = LOOPS.flatMap((loop) => {
		const code = loops[loop];
		if (code === undefined) return [];
		const { text, ...others } = code;
		const file = text === undefined ? {} : { text: text === null ? null : put(pathOf(FILE_NAMES[loop]), text) };
		return [[loop, { ...others, ...file }] as const];
	});
	const own = ownLoops?.map(({ text, ...others }) => ({
		...others,
		text: put(freePath(others.name, taken), text),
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
	};
	return [{ path: FACTORY_FILE, text: `${JSON.stringify(file, null, "\t")}\n` }, ...texts];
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

/** The private words that stand in what the files say: a person's own texts go in as they are. */
export function wordsInside(files: readonly CodeFile[], words: readonly string[]): string[] {
	const all = files.map(({ text }) => text.toLowerCase());
	return words.filter((word) => all.some((text) => text.includes(word.toLowerCase())));
}
