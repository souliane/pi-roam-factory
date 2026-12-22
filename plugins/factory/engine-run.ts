// A session that ended, as the engine is told. What its agent handed in was kept as JSON: here it gets its shape back, and
// a report of an earlier version that no longer fits is told as one that can't be read.

import { checkValue, type Schema, type Static } from "@earendil-works/pi-roam/v1";
import type { Run } from "./engine/shapes.ts";
import { Answers, NothingBuilt, PullRequest, ReviewReport } from "./reports.ts";
import type { SessionLine } from "./tables.ts";

/** What each tool's report is kept as. */
export type Kept = {
	readonly review: ReviewReport;
	readonly code: Static<typeof NothingBuilt> | Static<typeof PullRequest>;
	readonly ship: Static<typeof Answers>;
};

/** How a session ended, and with what report. */
export function engineRun({ key, task, head, ended, report }: SessionLine): Run {
	const run = { key, head, ended: ended === "" ? "failed" : ended } as const;
	const said: unknown = report === "" ? null : JSON.parse(report);
	switch (task) {
		case "code":
			if (fits(NothingBuilt, said))
				return { ...run, task, report: { kind: "nothing to do", reason: said.nothing_to_do } };
			if (fits(PullRequest, said)) return { ...run, task, report: { kind: "pull request", ...said } };
			return { ...run, task, ...readAs(PullRequest, said), report: null };
		case "review":
			return { ...run, task, ...readAs(ReviewReport, said) };
		case "ship":
			return { ...run, task, ...readAs(Answers, said) };
	}
}

type Read<T> = { readonly report: T | null; readonly unreadable?: string };

function readAs<S extends Schema<unknown>>(shape: S, said: unknown): Read<Static<S>> {
	if (said === null || fits(shape, said)) return { report: said };
	return { report: null, unreadable: `Its report can't be read: ${checkValue(shape, said)}.` };
}

function fits<S extends Schema<unknown>>(shape: S, said: unknown): said is Static<S> {
	return checkValue(shape, said) === undefined;
}
