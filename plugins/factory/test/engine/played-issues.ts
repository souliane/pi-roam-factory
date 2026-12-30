// What the played GitHub says of an issue beside the list of them: what blocks it, and how it is when asked for alone, as a
// pull request is.

import type { PlayedIssue, PlayedPull } from "./played-github.ts";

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

export function restPull({ number, author, ended, endedAt, headRefOid, isCrossRepository }: PlayedPull): unknown {
	return {
		state: ended === null ? "open" : "closed",
		merged: ended === "merged",
		merged_at: ended === "merged" ? endedAt : null,
		closed_at: ended === null ? null : endedAt,
		number,
		user: author && { login: author.login },
		head: { sha: headRefOid, repo: { full_name: isCrossRepository ? "somebody/shop" : "acme/shop" } },
	};
}
