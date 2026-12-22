// The faults of the lint that are known and still to be repaired, how many of each rule in each file (`known.json`).
// The list only gets shorter: one more fault is red, and so is an entry that is repaired but still stands there.

/** File, rule, how many. */
export type Known = Readonly<Record<string, Readonly<Record<string, number>>>>;

export type Found = { readonly file: string; readonly line: number; readonly rule: string; readonly says: string };

export function counted(found: readonly Found[]): Known {
	const known: Record<string, Record<string, number>> = {};
	for (const { file, rule } of found.toSorted((a, b) => compare(a.file, b.file) || compare(a.rule, b.rule))) {
		known[file] ??= {};
		known[file][rule] = (known[file][rule] ?? 0) + 1;
	}
	return known;
}

export function total(known: Known): number {
	return Object.values(known)
		.flatMap((rules) => Object.values(rules))
		.reduce((sum, count) => sum + count, 0);
}

/** One line for each fault that is new, and for each entry that says more than there is. */
export function differences(found: readonly Found[], known: Known): readonly string[] {
	const now = counted(found);
	const fresh = found
		.filter(({ file, rule }) => (now[file]?.[rule] ?? 0) > (known[file]?.[rule] ?? 0))
		.map(({ file, line, rule, says }) => `${file}:${line} ${rule}: ${says}`);
	const repaired = Object.entries(known).flatMap(([file, rules]) =>
		Object.entries(rules)
			.filter(([rule, count]) => (now[file]?.[rule] ?? 0) < count)
			.map(([rule, count]) => `${file} ${rule}: ${now[file]?.[rule] ?? 0} left, ${count} in the list`),
	);
	return [...fresh, ...repaired];
}

/** Why the list may not go from `before` to `after`; no reason in a message changes that. */
export function longer(before: Known, after: Known): readonly string[] {
	const [was, is] = [total(before), total(after)];
	return is > was ? [`The list of known faults got longer: ${was} before, ${is} now. Repair the new ones.`] : [];
}

function compare(a: string, b: string): number {
	if (a === b) return 0;
	return a < b ? -1 : 1;
}
