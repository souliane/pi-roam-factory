// What GitHub shows that could give a loop something to do, asked about many repositories in one question. It costs so
// little that it can be asked all the time; a tick, which costs much more, runs once this changed.

import type { Answer } from "./answer.ts";
import { askGraphqlParts } from "./gh.ts";
import { glanceAt } from "./questions.ts";
import type { RunProgram } from "./run.ts";
import type { Loop } from "./shapes.ts";
import { ASKS_FOR_A_PAUSE, says } from "./trouble.ts";

/** How many repositories one question is about. */
const AT_ONCE = 10;
/** With less than this share of what a sign-in has in an hour, little is left. */
const LITTLE = 0.2;

/** By loop, what it goes by: where that differs, field by field, there is news for it. */
export type Glance = Readonly<Record<Loop, unknown>> & {
	/** How many open issues are without the label. No loop goes by it, so a new one costs no look. */
	readonly unlabelled: number;
};

export type Glanced = {
	/** Little is left of GitHub's allowance, so it wants to be asked less often. */
	readonly isLow: boolean;
	/** By repository, as it was named; one that GitHub doesn't show is missing. */
	readonly seen: ReadonlyMap<string, Glance>;
};

type Asked = { readonly repositories: readonly string[]; readonly label: string };

export async function glance(run: RunProgram, { repositories, label }: Asked): Promise<Glanced> {
	const seen = new Map<string, Glance>();
	let isLow = false;
	try {
		for (let from = 0; from < repositories.length; from += AT_ONCE) {
			const some = repositories.slice(from, from + AT_ONCE);
			const data = await askGraphqlParts(run, glanceAt(some.length), { label, ...namesOf(some) });
			isLow ||= isLittle(data);
			for (const [name, found] of foundIn(data, some)) seen.set(name, found);
		}
	} catch (error) {
		// Nothing is left, or it was asked too fast.
		if (!says(error, ASKS_FOR_A_PAUSE)) throw error;
		return { isLow: true, seen };
	}
	return { isLow, seen };
}

function namesOf(repositories: readonly string[]): Record<string, string> {
	return Object.fromEntries(
		repositories.flatMap((repository, at) => {
			const [owner = "", name = ""] = repository.split("/");
			return [
				[`o${at}`, owner],
				[`n${at}`, name],
			];
		}),
	);
}

/** `rateLimit` is null where GitHub rations nothing. */
function isLittle(data: Answer): boolean {
	const allowance = data.at("rateLimit").maybe;
	return allowance !== null && allowance.at("remaining").number < allowance.at("limit").number * LITTLE;
}

function foundIn(data: Answer, repositories: readonly string[]): readonly (readonly [string, Glance])[] {
	return repositories.flatMap((name, at) => {
		const repository = data.at(`r${at}`).maybe;
		return repository === null ? [] : [[name, glanceOf(repository)] as const];
	});
}

function glanceOf(repository: Answer): Glance {
	const branch = repository.at("defaultBranchRef").maybe;
	const base = branch === null ? null : [branch.at("target", "oid").text, cameTo(branch.at("target"))];
	const issues = listed(repository.at("issues"), (issue) => [issue.at("number").number, issue.at("updatedAt").text]);
	const pulls = repository.at("pullRequests");
	return {
		code: [base, issues, listed(pulls, (pull) => pull.at("number").number)],
		review: listed(pulls, ofAReview),
		ship: [base, listed(pulls, allOfAPull)],
		unlabelled: repository.at("open", "totalCount").number - issues[0],
	};
}

/** How many there are, and those that changed last: more than one question reads. */
function listed<T>(list: Answer, read: (node: Answer) => T): readonly [number, readonly T[]] {
	return [list.at("totalCount").number, list.at("nodes").list.map(read)];
}

/** What a review goes by: the commit, its checks, and whether anything was said or changed about it. */
function ofAReview(pull: Answer): readonly unknown[] {
	const commit = pull.at("commits", "nodes").list[0]?.at("commit");
	const checks = commit === undefined ? null : cameTo(commit);
	const head = pull.at("headRefOid").text;
	return [pull.at("number").number, pull.at("updatedAt").text, head, checks, pull.at("isDraft").flag];
}

/** What repairing and merging go by. */
function allOfAPull(pull: Answer): readonly unknown[] {
	const threads = pull.at("reviewThreads", "nodes").list;
	return [
		...ofAReview(pull),
		pull.at("mergeable").text,
		pull.at("mergeStateStatus").text,
		pull.at("reviewDecision").maybe?.text ?? null,
		threads.filter((thread) => !thread.at("isResolved").flag).length,
	];
}

/** What the checks of a commit came to; `null`: nothing yet, and that one runs is nothing to act on. */
function cameTo(commit: Answer): string | null {
	const sum = commit.at("statusCheckRollup").maybe;
	const state = sum?.at("state").text ?? null;
	if (sum === null || state === "PENDING" || state === "EXPECTED") return null;
	// Once red it stays red for GitHub, also when a check runs again and passes: only their number tells of that.
	return state === "SUCCESS" ? state : `${state} of ${sum.at("contexts", "totalCount").number}`;
}
