// What the played GitHub says of an issue beside the list of them: what blocks it, and how it is when asked for alone.

import type { PlayedIssue } from "./played-github.ts";

export type PlayedBlocker = { number: number; state: "OPEN" | "CLOSED"; repository: { nameWithOwner: string } };

export function blocker(number: number, repository = "acme/shop"): PlayedBlocker {
	return { number, state: "OPEN", repository: { nameWithOwner: repository } };
}

/** Where the sign-in can't read a blocker, GitHub refuses that one alone and answers all else. */
export function withRefusals(page: object, issues: readonly Pick<PlayedIssue, "blockedBy">[]): object {
	const isRefused = issues.some(({ blockedBy }) => blockedBy.nodes.includes(null));
	return isRefused ? { ...page, errors: [{ type: "FORBIDDEN" }] } : page;
}

export function restIssue({ open, labels }: PlayedIssue): unknown {
	return { state: open ? "open" : "closed", labels: labels.map((name) => ({ name })) };
}
