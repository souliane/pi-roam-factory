// The checks of a commit, as the played GitHub tells them.

export type PlayedCheck =
	| {
			__typename: "CheckRun";
			name: string;
			conclusion: string | null;
			detailsUrl: string | null;
			/** `null`: another service's check, which is no run of GitHub's. */
			checkSuite: { workflowRun: { databaseId: number } | null };
	  }
	| { __typename: "StatusContext"; context: string; state: string; targetUrl: string | null };

export type PlayedCommit = { oid: string; statusCheckRollup: Rollup | null };

/** One check named "test"; `null`: no check at all. */
export function commitWith(oid: string, state: string | null): PlayedCommit {
	const conclusion = state === "SUCCESS" || state === "FAILURE" ? state : null;
	return {
		oid,
		statusCheckRollup: state === null ? null : { state, contexts: { nodes: [checkNamed("test", conclusion)] } },
	};
}

/** `run`: that of GitHub it belongs to. */
export function checkNamed(name: string, conclusion: string | null, run: number | null = null): PlayedCheck {
	const checkSuite = { workflowRun: run === null ? null : { databaseId: run } };
	return { __typename: "CheckRun", name, conclusion, detailsUrl: "https://ci.example/1", checkSuite };
}

type Rollup = { state: string; contexts: { nodes: PlayedCheck[] } };
