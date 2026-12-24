// A factory in three figures, as every list shows it: what waits for a person, what an agent is on, what failed.

import { fits } from "../shared/json.ts";
import { FactorySummary, laneOf, type WorkItem } from "./contract.ts";

/**
 * The figures of `works` (its pieces of work), `runs` (its loops, in every repository) and `asks`: how many open questions
 * are about no piece of work, such as a sign-in that is missing.
 */
export function figuresOf(
	works: readonly Pick<WorkItem, "state" | "waits">[],
	runs: readonly { readonly failing: boolean }[],
	asks: number,
): FactorySummary {
	const lanes = works.map(laneOf);
	return {
		waiting: asks + lanes.filter((lane) => lane === "you").length,
		working: lanes.filter((lane) => lane === "working").length,
		failing: runs.filter(({ failing }) => failing).length,
	};
}

/** Whether both say the same. */
export function sameFigures(a: FactorySummary, b: FactorySummary): boolean {
	return a.waiting === b.waiting && a.working === b.working && a.failing === b.failing;
}

/** Whether a row's summary is a factory's: a row's may be another version's, or none. */
export function isFigures(summary: unknown): summary is FactorySummary {
	return fits(FactorySummary.schema, summary);
}
