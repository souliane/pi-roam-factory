// How much a change grows the product, and how large the whole may be. Counted is what runs in a plugin: no tests, no
// generated files, no texts for people. The number judges nothing: above it, the message says what people get for it.

/** Above so many lines more than less, a change says why. */
export const MOST = 300;

export type Change = { readonly added: number; readonly removed: number };

export function isProduct(file: string): boolean {
	return /^plugins\/.+\.(tsx?|css)$/.test(file) && !/\/test\/|\.generated\./.test(file);
}

/** The lines in what `git diff --numstat -z --find-renames` says: a file that only moved has none. */
export function changeIn(numstat: string): Change {
	// `3⇥1⇥name∅`, and of a moved file `3⇥1⇥∅old∅new∅`; a picture has `-` for its lines.
	const all = [...numstat.matchAll(/(\d+|-)\t(\d+|-)\t(?:([^\0]+)|\0[^\0]+\0([^\0]+))\0/g)];
	const mine = all.filter(([, more, , name, moved]) => more !== "-" && isProduct(name ?? moved ?? ""));
	const sum = (at: 1 | 2) => mine.reduce((lines, found) => lines + Number(found[at]), 0);
	return { added: sum(1), removed: sum(2) };
}

export function inWords({ added, removed }: Change): string {
	return `Lines of the product: +${added} −${removed}, net ${added - removed}.`;
}

/** `messages`: of the commit, or of all commits of a change. */
export function growthFault({ added, removed }: Change, messages: string): string | null {
	const net = added - removed;
	if (net <= MOST || saysWhy(messages)) return null;
	return `It grows the product by ${net} lines, more than ${MOST}. Say in the message: Grows: <what people get for it>`;
}

/** The whole, looked at once for each version, so that no branch trips over another's lines. */
export type Whole = {
	readonly lines: number;
	/** The most it may have, as the version writes it down, and as the one before did; `null`: there was none. */
	readonly most: number;
	readonly mostBefore: number | null;
};

export function wholeFault({ lines, most, mostBefore }: Whole, messages: string): string | null {
	const file = "scripts/quality/most-lines.txt";
	if (lines > most)
		return `The product has ${lines} lines, and ${file} allows ${most}. Take something out, or raise it there.`;
	if (most - lines > MOST)
		return `The product has ${lines} lines: write that into ${file} instead of ${most}, so that it stays small.`;
	if (mostBefore !== null && most > mostBefore && !saysWhy(messages))
		return `${file} goes up from ${mostBefore} to ${most}. Say in the message: Grows: <what people get for it>`;
	return null;
}

function saysWhy(messages: string): boolean {
	return /^Grows: \S.{9,}$/m.test(messages);
}
