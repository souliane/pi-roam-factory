// What differs between two texts, line by line. Pure.

/** A line both texts have, one only the first has, one only the second has. */
export type Line = { readonly kind: "same" | "gone" | "new"; readonly text: string };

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
	const gone = (text: string): Line => ({ kind: "gone", text });
	const added = (text: string): Line => ({ kind: "new", text });
	if (before.length * after.length > PAIRS_MOST) return [...before.map(gone), ...after.map(added)];
	const longest = commonLengths(before, after);
	const lines: Line[] = [];
	let [i, j] = [0, 0];
	while (i < before.length && j < after.length) {
		if (before[i] === after[j]) {
			lines.push({ kind: "same", text: before[i]! });
			i += 1;
			j += 1;
		} else if (longest[i + 1]![j]! >= longest[i]![j + 1]!) {
			lines.push(gone(before[i]!));
			i += 1;
		} else {
			lines.push(added(after[j]!));
			j += 1;
		}
	}
	return [...lines, ...before.slice(i).map(gone), ...after.slice(j).map(added)];
}

/** How many lines, in order, the rest of `a` from `i` and the rest of `b` from `j` have in common, at `[i][j]`. */
function commonLengths(a: readonly string[], b: readonly string[]): number[][] {
	const table = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
	for (let i = a.length - 1; i >= 0; i -= 1)
		for (let j = b.length - 1; j >= 0; j -= 1)
			table[i]![j] = a[i] === b[j] ? table[i + 1]![j + 1]! + 1 : Math.max(table[i + 1]![j]!, table[i]![j + 1]!);
	return table;
}
