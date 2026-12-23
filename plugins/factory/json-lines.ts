// In which line of a JSON text each value stands. Pure.

import type { Path } from "./check-shape.ts";

const TOKENS = /"(?:\\.|[^"\\])*"|[{}[\],:]|[^\s{}[\],:"]+/g;

/** Tells the line of the value at a path in `json`, a text that parses; of the nearest one around it if there is none. */
export function linesOf(json: string): (path: Path) => number {
	const lines = new Lines();
	let line = 1;
	let end = 0;
	for (const { 0: token, index } of json.matchAll(TOKENS)) {
		line += newLines(json.slice(end, index));
		end = index + token.length;
		lines.take(token, line);
	}
	return (path) => lines.of(path);
}

/** Follows a JSON text token by token and notes where each value stands. */
class Lines {
	readonly #lines = new Map<string, number>();
	/** The objects and lists around the next token, each with the name or the place it is at. */
	readonly #around: { readonly list: boolean; at: string | number; wantsName: boolean }[] = [];

	take(token: string, line: number): void {
		const around = this.#around.at(-1);
		if (token === ":") return;
		if (token === "}" || token === "]") this.#around.pop();
		else if (token === ",") this.#next();
		else if (around?.wantsName === true) {
			around.at = String(JSON.parse(token));
			around.wantsName = false;
			this.#note(line);
		} else this.#value(token, line);
	}

	of(path: Path): number {
		const found = path.map((_step, index) => this.#lines.get(JSON.stringify(path.slice(0, path.length - index))));
		return found.find((line) => line !== undefined) ?? 1;
	}

	#next(): void {
		const around = this.#around.at(-1);
		if (around === undefined) return;
		if (around.list) around.at = Number(around.at) + 1;
		else around.wantsName = true;
	}

	#value(token: string, line: number): void {
		if (this.#around.at(-1)?.list === true) this.#note(line);
		if (token === "{" || token === "[") this.#around.push({ list: token === "[", at: 0, wantsName: token === "{" });
	}

	#note(line: number): void {
		this.#lines.set(JSON.stringify(this.#around.map(({ at }) => at)), line);
	}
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
