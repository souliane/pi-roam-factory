// Texts more than one plugin here says, each taken into its own catalog.

/** When a loop ran last and runs next. */
export const runTimeTexts = {
	lastRun: (when: string) => `Last run ${when}`,
	neverRan: "Hasn't run yet",
	nextRun: (when: string) => `Next run ${when}`,
	nextRunSoon: "Next run in a moment",
};

/** A plugin's `t` for these. */
export type RunTimeWords = {
	(key: "neverRan" | "nextRunSoon"): string;
	(key: "lastRun" | "nextRun", when: string): string;
};
