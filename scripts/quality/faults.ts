// How many faults a check found, and whether a change may go into a branch with those of before and after.

/** How many faults each check found, by its name. */
export type Faults = Readonly<Record<string, number>>;

/** What a check that failed says about how much it found. One that can't be read counts as one fault. */
export function faultsIn(program: string, said: string): number {
	return Math.max(1, counted(program, said));
}

function counted(program: string, said: string): number {
	switch (program) {
		case "tsc":
			return said.match(/error TS\d+/g)?.length ?? 1;
		case "node":
			return sum(said, /^Found (\d+) errors\./gm) || (said.match(/^TypeScript doesn't look at /gm)?.length ?? 1);
		case "biome":
			return sum(said, /^Found (\d+) (?:error|warning)s?\./gm);
		case "knip":
			return sum(said, /^[A-Z].* \((\d+)\)$/gm);
		case "depcruise":
			return sum(said, /\((\d+) errors?, /g);
		default:
			return 1;
	}
}

function sum(said: string, pattern: RegExp): number {
	return [...said.matchAll(pattern)].reduce((all, [, count]) => all + Number(count), 0);
}

/** Why a change may not go in: every check that found something. */
export function refusal(found: Faults): readonly string[] {
	return Object.entries(found)
		.filter(([, faults]) => faults > 0)
		.map(([name, faults]) => `${name}: ${faults} found`);
}
