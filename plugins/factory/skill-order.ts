// The order of the sets of skills: of two skills with one name, the one of the earlier set counts. Pure.

type Named = { readonly repository: string };

/** `sets` in the order of `names`; those it doesn't name come after them, as they were. */
export function inOrder<T extends Named>(sets: readonly T[], names: readonly string[]): readonly T[] {
	const places = new Map(names.map((name, place) => [name.toLowerCase(), place]));
	const placeOf = ({ repository }: Named) => places.get(repository.toLowerCase()) ?? names.length;
	return sets.toSorted((a, b) => placeOf(a) - placeOf(b));
}

/** The names of `sets`, with `repository` before the one that is above it; `null`: it is the first. */
export function movedUp(sets: readonly Named[], repository: string): string[] | null {
	const names = sets.map((set) => set.repository);
	const place = names.indexOf(repository);
	return place < 1 ? null : names.toSpliced(place - 1, 2, repository, names[place - 1] ?? repository);
}
