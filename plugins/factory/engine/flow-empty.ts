// The steps of a pull request of ours that changes nothing any more, a part of the table for pull requests in flow.ts.

import { itIsOursAndChangesNothing, itIsWantedAllTheSame } from "./case-empty.ts";
import type { Row } from "./row.ts";
import type { State } from "./shapes.ts";

const BEFORE_AN_AGENT: readonly State[] = ["found", "findings", "ready"];

/** Before any agent starts on it. */
export const EMPTY_FOUND: readonly Row[] = [
	{
		from: BEFORE_AN_AGENT,
		when: "Reviewing is due",
		only: itIsOursAndChangesNothing,
		to: "stuck",
		and: ["ask a person"],
	},
	{
		from: BEFORE_AN_AGENT,
		when: "Shipping is due",
		only: itIsOursAndChangesNothing,
		to: "stuck",
		and: ["ask a person"],
	},
];

/** The answer to its card. */
export const EMPTY_ASKED: readonly Row[] = [
	{
		from: ["stuck"],
		when: "a person says yes",
		only: itIsOursAndChangesNothing,
		to: "closed",
		and: ["close the pull request"],
	},
	{
		from: ["stuck"],
		when: "sent back with a wish",
		only: itIsWantedAllTheSame,
		to: "findings",
		and: ["count from zero"],
	},
];
