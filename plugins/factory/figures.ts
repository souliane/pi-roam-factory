// A factory in three figures, as every list shows it: what waits for a person, what an agent is on, what failed.

import { FactorySummary, laneOf, type WorkItem } from "./contract.ts";
import { fits } from "./fits.ts";

/** The figures of `works` (its pieces of work) and `runs` (its loops, in every repository). */
export function figuresOf(
	works: readonly Pick<WorkItem, "state" | "waits">[],
	runs: readonly { readonly failing: boolean }[],
): FactorySummary {
	const lanes = works.map(laneOf);
	return {
		waiting: lanes.filter((lane) => lane === "you").length,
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
