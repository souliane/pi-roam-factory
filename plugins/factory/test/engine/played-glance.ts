// What the played GitHub answers to a glance: every repository it names is this one.

import type { PlayedGitHub } from "./played-github.ts";

export function glanceAnswer(github: PlayedGitHub, given: Readonly<Record<string, string>>): unknown {
	const issues = [...github.issues.values()].filter((issue) => issue.open && issue.labels.includes(given.label ?? ""));
	const pulls = [...github.pulls.values()].filter((pull) => pull.ended === null);
	const changed = (number: number) => github.changedAt.get(number) ?? "2026-12-22T10:00:00Z";
	const list = (nodes: readonly unknown[]) => ({ totalCount: nodes.length, nodes });
	const repository = {
		defaultBranchRef: github.repository.defaultBranchRef,
		issues: list(issues.map(({ number }) => ({ number, updatedAt: changed(number) }))),
		pullRequests: list(
			pulls.map((pull) => ({
				number: pull.number,
				updatedAt: changed(pull.number),
				isDraft: pull.isDraft,
				headRefOid: pull.headRefOid,
				mergeable: pull.mergeable,
				mergeStateStatus: pull.mergeStateStatus,
				reviewDecision: pull.reviewDecision,
				commits: pull.commits,
				reviewThreads: { nodes: pull.reviewThreads.nodes.map(({ isResolved }) => ({ isResolved })) },
			})),
		),
	};
	const named = Object.keys(given).filter((name) => /^n\d+$/.test(name));
	const data = Object.fromEntries(named.map((name) => [`r${name.slice(1)}`, repository]));
	return { data: { rateLimit: github.allowance, ...data } };
}
