// What the tests leave out, from the counts of a run (`lcov.info`): changed lines, and functions.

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

/** Those of `lines` that `lcov` counts and that never ran. A file it doesn't know holds no code that is measured. */
export function linesNotRun(lcov: string, lines: ReadonlySet<string>): readonly string[] {
	const missed: string[] = [];
	let file = "";
	for (const line of lcov.split("\n")) {
		if (line.startsWith("SF:")) file = line.slice("SF:".length);
		const never = /^DA:(\d+),0$/.exec(line);
		if (never && lines.has(`${file}:${never[1]}`)) missed.push(`${file}:${never[1]}`);
	}
	return missed;
}

/** A function that never ran: `file:line`. */
export type Functions = { readonly all: number; readonly notRun: readonly string[] };

/**
 * The functions `lcov` counts, one for each line one begins at. A file that ran both by itself and built into a facet
 * has its functions in there twice, the second time under the short name the build gave it: it ran if either did.
 */
export function functionsIn(lcov: string): Functions {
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
