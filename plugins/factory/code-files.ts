// A factory's code as files: `factory.json`, and a Markdown file for each text that isn't the shipped one. Pure.

import { type Code, FORMAT, type LoopName, VERSION } from "./code.ts";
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
	const { repositories: _names, ...others } = code;
	return {
		...(extras.repositories ? code : others),
		settings: extras.privateWords ? code.settings : settings,
	};
}

/** `code` as its files, `factory.json` first. */
export function filesOf({ settings, loops, ownLoops, repositories }: Code): CodeFile[] {
	const texts: CodeFile[] = [];
	const taken = new Set<string>(Object.values(FILE_NAMES));
	const put = (name: string, text: string) => {
		const path = `${TEXTS}${name}.md`;
		texts.push({ path, text: `${text.trimEnd()}\n` });
		return path;
	};
	const named = LOOPS.flatMap((loop) => {
		const code = loops[loop];
		if (code === undefined) return [];
		const { text, ...others } = code;
		const file = text === undefined ? {} : { text: text === null ? null : put(FILE_NAMES[loop], text) };
		return [[loop, { ...others, ...file }] as const];
	});
	const own = ownLoops?.map(({ text, ...others }) => ({ ...others, text: put(freeName(others.name, taken), text) }));
	const file = {
		format: FORMAT,
		version: VERSION,
		settings,
		loops: Object.fromEntries(named),
		ownLoops: own,
		repositories,
	};
	return [{ path: FACTORY_FILE, text: `${JSON.stringify(file, null, "\t")}\n` }, ...texts];
}

/** A file's name for a loop called `name`, not `taken` yet: plain letters, so that it is one on every machine. */
function freeName(name: string, taken: Set<string>): string {
	const plain =
		name
			.normalize("NFKD")
			.toLowerCase()
			.replace(/\p{M}/gu, "")
			.replace(/[^a-z0-9]+/g, "-")
			.replace(/^-+|-+$/g, "") || "loop";
	let free = plain;
	for (let count = 2; taken.has(free); count += 1) free = `${plain}-${count}`;
	taken.add(free);
	return free;
}

/** The private words that stand in what the files say, which goes in as it is. */
export function wordsInside(files: readonly CodeFile[], words: readonly string[]): string[] {
	const all = files.map(({ text }) => text.toLowerCase());
	return words.filter((word) => all.some((text) => text.includes(word.toLowerCase())));
}
