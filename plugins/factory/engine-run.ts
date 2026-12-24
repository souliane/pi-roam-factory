// A session that ended, as the engine is told. What its agent handed in was kept as JSON: here it gets its shape back, and
// a report of an earlier version that no longer fits is told as one that can't be read.

import { checkValue, type Schema, type Static } from "@earendil-works/pi-roam/v1";
import { fits } from "../shared/json.ts";
import { none } from "../shared/none.ts";
import type { Run } from "./engine/shapes.ts";
import { Answers, KeptReview, NothingBuilt, PullRequest, SecondReport } from "./reports.ts";
import { factsOf, setupFailureIn } from "./session-facts.ts";
import type { SessionLine } from "./tables.ts";

const NONE = none<SessionLine["session"]>();

/** What each tool's report is kept as. */
export type Kept = {
	readonly review: Static<typeof KeptReview>;
	readonly second: Static<typeof SecondReport>;
	readonly code: Static<typeof NothingBuilt> | Static<typeof PullRequest>;
	readonly ship: Static<typeof Answers>;
};

/** How a session ended, and with what report. */
export function engineRun({ key, task, head, ended, report, facts, session }: SessionLine): Run {
	const run = { key, head, ended: ended === "" ? "failed" : ended } as const;
	const said: unknown = report === "" ? null : JSON.parse(report);
	switch (task) {
		case "code":
			if (fits(NothingBuilt, said))
				return { ...run, task, report: { kind: "nothing to do", reason: said.nothing_to_do } };
			if (fits(PullRequest, said)) return { ...run, task, report: { kind: "pull request", ...said } };
			return { ...run, task, ...readAs(PullRequest, said), report: null };
		case "review":
			return { ...run, task, ...readAs(KeptReview, said), ...neverBegun({ facts, session, ended }) };
		case "second":
			return { ...run, task, ...readAs(SecondReport, said) };
		case "ship":
			return {
				...run,
				task,
				...readAs(Answers, said),
				...(facts !== "" && setupWorked({ facts }) ? { setupWorks: true } : {}),
			};
	}
}

/**
 * A review whose session was not even made, since the setup fails on its commit alone (`folder-setup.ts`). Any other pull
 * request than ours is reviewed all the same: if its session wasn't made, that has another reason.
 */
function neverBegun({
	facts,
	session,
	ended,
}: Pick<SessionLine, "facts" | "session" | "ended">): Pick<Run, "setupFails"> {
	if (session !== NONE || ended !== "failed" || facts === "" || !factsOf({ facts }).is_ours) return {};
	const setupFails = setupFailureIn({ facts });
	return setupFails === null ? {} : { setupFails };
}

function setupWorked(row: Pick<SessionLine, "facts">): boolean {
	const { setup } = factsOf(row);
	return setup !== undefined && setup.failed === undefined;
}

type Read<T> = { readonly report: T | null; readonly unreadable?: string };

function readAs<S extends Schema<unknown>>(shape: S, said: unknown): Read<Static<S>> {
	if (said === null || fits(shape, said)) return { report: said };
	return { report: null, unreadable: `Its report can't be read: ${checkValue(shape, said)}.` };
}
