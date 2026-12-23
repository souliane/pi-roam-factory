// Where a value of a factory comes from: what is shipped, the repository with its code, or somebody here. Pure.

import type { Code } from "./code.ts";
import { type Change, keyOf } from "./code-change.ts";
import { backToShipped, difference } from "./code-difference.ts";

/** Where a value comes from; one that is as shipped counts as shipped, whoever says so too. */
export type Origin = "shipped" | "repository" | "here";

/** Tells the origin of each value of `here` by its key (`keyOf`); `there`: what the repository says, `null`: none. */
export function originsOf(here: Code, there: Code | null): (key: string) => Origin {
	const notShipped = new Set(backToShipped(here).map(keyOf));
	const otherThere = new Set(there === null ? [] : difference(here, there).map(keyOf));
	const saidThere = there === null ? new Set() : keysOf(there);
	return (key) => {
		if (otherThere.has(key)) return "here";
		if (!notShipped.has(key)) return "shipped";
		return saidThere.has(key) ? "repository" : "here";
	};
}

/** What was changed here in a part the repository says nothing about: it is neither asked about nor proposed. */
export function unsaid(here: Code, there: Code): Change[] {
	const said = keysOf(there);
	// A list says all there is: what isn't on it was taken off here, and that is proposed.
	const isListed = (change: Change) => change.kind === "skill-fits" && there.skillFits !== undefined;
	return backToShipped(here).filter((change) => !(said.has(keyOf(change)) || isListed(change)));
}

/** The keys of the settings, steps and loops that `code` says something about. */
function keysOf({ settings, steps = {}, loops, skillFits = [] }: Code): Set<string> {
	const under = (path: string, values: object) =>
		Object.entries(values).flatMap(([name, value]) => (value === undefined ? [] : [`${path}.${name}`]));
	return new Set([
		...under("settings", settings),
		...Object.entries(steps).flatMap(([step, values]) => under(`steps.${step}`, values)),
		...Object.entries(loops).flatMap(([loop, values]) => under(`loops.${loop}`, values)),
		...skillFits.map(({ skill }) => `skillFits.${skill}`),
	]);
}
