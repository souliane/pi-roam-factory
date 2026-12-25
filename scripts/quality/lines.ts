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

/** The whole, once a change is in. */
export type Whole = Change & {
	readonly lines: number;
	/** How many it may have, as the change writes it down, and as it was before; `null`: there was none. */
	readonly most: number;
	readonly mostBefore: number | null;
};

/** Red for the change that grows the product past its ceiling: it sets a new one, with room for small ones after it. */
export function wholeFault({ added, removed, lines, most, mostBefore }: Whole, messages: string): string | null {
	const file = "scripts/quality/most-lines.txt";
	const reason = "say in the message: Grows: <what people get for it>";
	if (added > removed && lines > most) {
		const next = Math.ceil((lines + MOST) / 1000) * 1000;
		return `The product has ${lines} lines now, and ${file} allows ${most}. Take something out, or write ${next} there and ${reason}`;
	}
	if (mostBefore !== null && most > mostBefore && !saysWhy(messages))
		return `${file} goes up from ${mostBefore} to ${most}. Lower it, or ${reason}`;
	return null;
}

function saysWhy(messages: string): boolean {
	return /^Grows: \S.{9,}$/m.test(messages);
}
