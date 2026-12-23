// What differs between two texts, line by line. Pure.

/** A line both texts have, one only the first has, one only the second has. */
export type Line = { readonly kind: "same" | "gone" | "new"; readonly text: string };

/** The lines of a JSON text without their indent, each after the names it stands below: `steps › code › "minutes": 60,`. */
export function withNames(lines: readonly Line[]): Line[] {
	const names: string[] = [];
	return lines.map(({ kind, text }) => {
		const said = text.trimStart();
		const depth = text.length - said.length;
		const above = names.slice(0, depth).filter((name) => name !== "");
		names.splice(depth, names.length, /^"([^"]+)": [[{]/.exec(said)?.[1] ?? "");
		return { kind, text: [...above, said].join(" › ") };
	});
}

/** Above so many pairs of lines the middle is told as replaced whole: a page must not stand still over it. */
const PAIRS_MOST = 1_000_000;

/** The lines of `from` and `to` in order, a gone one before the new one in its place. */
export function textDifference(from: string, to: string): Line[] {
	const before = from === "" ? [] : from.split("\n");
	const after = to.split("\n");
	const start = commonStart(before, after);
	const end = commonStart(before.slice(start).reverse(), after.slice(start).reverse());
	const same = (lines: readonly string[]) => lines.map((text): Line => ({ kind: "same", text }));
	return [
		...same(before.slice(0, start)),
		...middle(before.slice(start, before.length - end), after.slice(start, after.length - end)),
		...same(before.slice(before.length - end)),
	];
}

function commonStart(a: readonly string[], b: readonly string[]): number {
	const differs = a.findIndex((line, index) => line !== b[index]);
	return differs === -1 ? a.length : differs;
}

function middle(before: readonly string[], after: readonly string[]): Line[] {
	const gone = before.map((text): Line => ({ kind: "gone", text }));
	const added = after.map((text): Line => ({ kind: "new", text }));
	if (before.length * after.length > PAIRS_MOST) return [...gone, ...added];
	const longest = commonLengths(before, after);
	const lengthAt = (i: number, j: number) => longest[i]?.[j] ?? 0;
	const lines: Line[] = [];
	let j = 0;
	for (const [i, line] of gone.entries()) {
		// What was added stands before the next line both have.
		while (j < after.length && after[j] !== line.text && lengthAt(i, j + 1) > lengthAt(i + 1, j)) {
			lines.push(...added.slice(j, j + 1));
			j += 1;
		}
		const isInBoth = j < after.length && after[j] === line.text;
		lines.push(isInBoth ? { kind: "same", text: line.text } : line);
		if (isInBoth) j += 1;
	}
	return [...lines, ...added.slice(j)];
}

/** How many lines, in order, the rest of `a` from `i` and the rest of `b` from `j` have in common, at `[i][j]`. */
function commonLengths(a: readonly string[], b: readonly string[]): number[][] {
	let below = new Array<number>(b.length + 1).fill(0);
	const rows = [below];
	for (const line of a.toReversed()) {
		const row = new Array<number>(b.length + 1).fill(0);
		for (let j = b.length - 1; j >= 0; j -= 1)
			row[j] = line === b[j] ? (below[j + 1] ?? 0) + 1 : Math.max(below[j] ?? 0, row[j + 1] ?? 0);
		rows.push(row);
		below = row;
	}
	return rows.reverse();
}
