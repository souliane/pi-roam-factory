// What the tests leave out, from the counts of a run: changed lines (`coverage-final.json`), and functions (`lcov.info`).

import { relative } from "node:path";

/** The added lines of a `git diff --unified=0`, as `file:line`. */
export function addedLines(diff: string): ReadonlySet<string> {
	const added = new Set<string>();
	let file = "";
	for (const line of diff.split("\n")) {
		if (line.startsWith("+++ ")) file = line.slice("+++ b/".length);
		const hunk = /^@@ -\S+ \+(\d+)(?:,(\d+))? @@/.exec(line);
		if (hunk === null) continue;
		const first = Number(hunk[1]);
		for (let number = first; number < first + Number(hunk[2] ?? 1); number += 1) added.add(`${file}:${number}`);
	}
	return added;
}

/** How many places were counted, and those that never ran: `file:line`. */
export type Counted = { readonly all: number; readonly notRun: readonly string[] };

type Place = { readonly line: number };

/** What c8 counts in one file, as far as it is read here. */
type FileCounts = {
	readonly statementMap: Readonly<Record<string, { readonly start: Place }>>;
	readonly s: Readonly<Record<string, number>>;
	readonly fnMap: Readonly<
		Record<string, { readonly name: string; readonly loc: { readonly start: Place; readonly end: Place } }>
	>;
	readonly f: Readonly<Record<string, number>>;
};

/** `coverage-final.json`: each file by its whole path. */
export type Report = Readonly<Record<string, FileCounts>>;

/**
 * Those of `lines` (`file:line`, from `root`) that the report counts, and those of them that never ran. A file it
 * doesn't know holds no code that is measured.
 */
export function judgedLines(report: Report, root: string, lines: ReadonlySet<string>): Counted {
	let all = 0;
	const notRun: string[] = [];
	for (const [path, counts] of Object.entries(report)) {
		const file = relative(root, path);
		const inNeverRun = neverRunIn(counts);
		for (const [id, { start }] of Object.entries(counts.statementMap)) {
			const place = `${file}:${start.line}`;
			if (!lines.has(place)) continue;
			all += 1;
			if (counts.s[id] === 0 || inNeverRun.has(start.line)) notRun.push(place);
		}
	}
	return { all, notRun };
}

/**
 * The lines of the functions that never ran: where each begins, and those inside it. The counts of the lines don't
 * always tell: a built facet counts every line of a file it was built from as run, also of what the build left out of
 * it, and that hides a function which never ran where it is held. Whoever holds it says so all the same.
 */
function neverRunIn({ fnMap, f }: FileCounts): ReadonlySet<number> {
	// By the line they begin at, as in `functionsIn`: one that is counted twice ran if either did.
	const functions = new Map<number, { readonly isRun: boolean; readonly end: number }>();
	for (const [id, { name, loc }] of Object.entries(fnMap)) {
		// What V8 or c8 made up has its name in brackets, and reaches over more than a function.
		if (/^[<(]/.test(name)) continue;
		const known = functions.get(loc.start.line);
		const isRun = known?.isRun === true || f[id] !== 0;
		functions.set(loc.start.line, { isRun, end: Math.min(known?.end ?? loc.end.line, loc.end.line) });
	}
	const lines = new Set<number>();
	for (const [start, { isRun, end }] of functions) {
		if (isRun) continue;
		lines.add(start);
		// Its last line may hold code beside it.
		for (let line = start + 1; line < end; line += 1) lines.add(line);
	}
	return lines;
}

/**
 * The functions `lcov` counts, one for each line one begins at. A file that ran both by itself and built into a facet
 * has its functions in there twice, the second time under the short name the build gave it: it ran if either did.
 */
export function functionsIn(lcov: string): Counted {
	const ran = new Map<string, boolean>();
	let file = "";
	let places: string[] = [];
	for (const line of lcov.split("\n")) {
		if (line.startsWith("SF:")) {
			file = line.slice("SF:".length);
			places = [];
		}
		const begins = /^FN:(\d+),/.exec(line);
		if (begins) places.push(`${file}:${begins[1]}`);
		const count = /^FNDA:(\d+),/.exec(line);
		const place = count && places.shift();
		if (place) ran.set(place, ran.get(place) === true || Number(count[1]) > 0);
	}
	return { all: ran.size, notRun: [...ran].flatMap(([place, isRun]) => (isRun ? [] : [place])) };
}
