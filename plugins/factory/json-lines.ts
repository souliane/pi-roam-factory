// In which line of a JSON text each value stands. Pure.

import type { Path } from "./check-shape.ts";

const TOKENS = /"(?:\\.|[^"\\])*"|[{}[\],:]|[^\s{}[\],:"]+/g;

/** Tells the line of the value at a path in `json`, a text that parses; the nearest one around it if there is none. */
export function linesOf(json: string): (path: Path) => number {
	const lines = new Map<string, number>([["[]", 1]]);
	const inside: { list: boolean; at: string | number; wantsName: boolean }[] = [];
	const note = (line: number) => lines.set(JSON.stringify(inside.map(({ at }) => at)), line);
	let line = 1;
	let end = 0;
	for (const { 0: token, index } of json.matchAll(TOKENS)) {
		line += newLines(json.slice(end, index));
		end = index + token.length;
		const around = inside.at(-1);
		if (token === "}" || token === "]") inside.pop();
		else if (token === ",") {
			if (around?.list) around.at = Number(around.at) + 1;
			else if (around !== undefined) around.wantsName = true;
		} else if (around?.wantsName) {
			around.at = JSON.parse(token) as string;
			around.wantsName = false;
			note(line);
		} else if (token !== ":") {
			if (around?.list) note(line);
			if (token === "{" || token === "[") inside.push({ list: token === "[", at: 0, wantsName: token === "{" });
		}
	}
	return (path) => {
		for (let length = path.length; length > 0; length -= 1) {
			const found = lines.get(JSON.stringify(path.slice(0, length)));
			if (found !== undefined) return found;
		}
		return 1;
	};
}

/** The line in which `json` stops being JSON, from what its parser said; `undefined`: it didn't say where. */
export function lineOfError(json: string, error: unknown): number | undefined {
	const said = error instanceof Error ? error.message : "";
	const position = /position (\d+)/.exec(said)?.[1];
	if (position !== undefined) return 1 + newLines(json.slice(0, Number(position)));
	return /unexpected end|EOF/i.test(said) ? 1 + newLines(json.trimEnd()) : undefined;
}

function newLines(text: string): number {
	return text.split("\n").length - 1;
}
