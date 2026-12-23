/** Those of `names` that stand there more than once: which one is meant can't be told. */
export function namesTwice(names: readonly string[]): string[] {
	return [...new Set(names.filter((name, index) => names.indexOf(name) !== index))];
}
