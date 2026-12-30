// The holes in packages that `npm run packages` lets pass for a few days; CONTRIBUTING.md says when one may stand here.
// Whoever takes the mended version in takes its entry out.

export type Accepted = {
	/** The advisory's number. */
	readonly advisory: string;
	readonly package: string;
	/** Why it does no harm here, in one sentence. */
	readonly why: string;
	/** The last day it counts (UTC, `2027-01-31`). */
	readonly until: string;
};

export const ACCEPTED: readonly Accepted[] = [
	{
		advisory: "GHSA-p9q2-3w37-w9wr",
		package: "minimatch",
		why: "Only c8 and Stryker, which measure our tests, use it, and only on patterns that we write ourselves.",
		until: "2027-01-03",
	},
];
