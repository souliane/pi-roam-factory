// The checks of a commit, as the played GitHub tells them.

export type PlayedCheck =
	| {
			__typename: "CheckRun";
			name: string;
			conclusion: string | null;
			startedAt: string | null;
			completedAt: string | null;
			detailsUrl: string | null;
			/** `null`: another service's check, which is no run of GitHub's. */
			checkSuite: { workflowRun: PlayedRun | null };
	  }
	| { __typename: "StatusContext"; context: string; state: string; targetUrl: string | null };

type PlayedRun = { databaseId: number; createdAt: string; event: string; workflow: { databaseId: number } };

export type PlayedSuite = { status: string; workflowRun: { databaseId: number } | null };

/** `null` for the whole list, or for one suite: GitHub leaves it out. */
export type PlayedSuites = { pageInfo: { hasNextPage: boolean }; nodes: (PlayedSuite | null)[] };

export type PlayedCommit = { oid: string; statusCheckRollup: Rollup | null; checkSuites: PlayedSuites | null };

/** A workflow of GitHub with a run that hasn't begun. */
export const QUEUED: PlayedSuite = { status: "QUEUED", workflowRun: { databaseId: 7 } };

export function suites(...nodes: (PlayedSuite | null)[]): PlayedSuites {
	return { pageInfo: { hasNextPage: false }, nodes };
}

/** One check named "test"; `null`: no check at all. */
export function commitWith(oid: string, state: string | null): PlayedCommit {
	const conclusion = state === "SUCCESS" || state === "FAILURE" ? state : null;
	return {
		oid,
		statusCheckRollup: state === null ? null : { state, contexts: contextsOf(checkNamed("test", conclusion)) },
		checkSuites: suites(),
	};
}

export function contextsOf(...nodes: PlayedCheck[]): Rollup["contexts"] {
	return { pageInfo: { hasNextPage: false }, nodes };
}

/** `began`, `ended`: minutes after ten; `null`: GitHub says nothing. `made`: when its run was. */
const MORE = {
	event: "pull_request",
	workflow: 1,
	page: 1,
	began: 0 as number | null,
	ended: undefined as number | null | undefined,
	made: undefined as number | undefined,
};

const at = (minutes: number) => new Date(Date.UTC(2026, 11, 22, 10, minutes)).toISOString();

/** `run`: that of GitHub it belongs to. */
export function checkNamed(
	name: string,
	conclusion: string | null,
	run: number | null = null,
	more: Partial<typeof MORE> = {},
): PlayedCheck {
	const {
		event,
		workflow,
		page,
		began,
		ended = conclusion === null ? null : (began ?? 0) + 1,
		made = began ?? 0,
	} = {
		...MORE,
		...more,
	};
	const workflowRun =
		run === null ? null : { databaseId: run, createdAt: at(made), event, workflow: { databaseId: workflow } };
	return {
		__typename: "CheckRun",
		name,
		conclusion,
		startedAt: began === null ? null : at(began),
		completedAt: ended === null ? null : at(ended),
		detailsUrl: `https://ci.example/${page}`,
		checkSuite: { workflowRun },
	};
}

type Rollup = { state: string; contexts: { pageInfo: { hasNextPage: boolean }; nodes: PlayedCheck[] } };
