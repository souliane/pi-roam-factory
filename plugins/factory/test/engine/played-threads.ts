// The comments on lines of a played pull request, as GitHub answers them.

import type { PlayedPull, PlayedThread, Written } from "./played-github.ts";

/** Each comment with when it was written; one without a time of its own is as old as the work. */
export function dated({ pageInfo, nodes: threads }: PlayedPull["reviewThreads"]) {
	const withTimes = (thread: PlayedThread) =>
		thread.comments.nodes.map((each) => ({ createdAt: "2026-12-22T10:05:00Z", ...each }));
	return {
		pageInfo,
		nodes: threads.map((each) => ({ ...each, comments: { ...each.comments, nodes: withTimes(each) } })),
	};
}

/** A second after the last one there. */
export function answerIn(thread: PlayedThread, answer: Written): void {
	const last = thread.comments.nodes.at(-1)?.createdAt ?? "2026-12-22T10:05:00Z";
	thread.comments.nodes.push({ ...answer, createdAt: new Date(Date.parse(last) + 1000).toISOString() });
}

let written = 0;

/** Each later than the last. */
export function commentOn(pull: PlayedPull, comment: Written, id: string): void {
	const threads = pull.reviewThreads.nodes;
	let thread = threads.find((known) => known.id === id);
	if (thread === undefined) {
		const comments = { pageInfo: { hasNextPage: false }, nodes: [] };
		thread = { id, isResolved: false, path: "src/cart.py", line: 3, comments };
		threads.push(thread);
	}
	written += 1;
	const createdAt = new Date(Date.UTC(2026, 11, 22, 10, 6) + written * 1000).toISOString();
	thread.comments.nodes.push({ ...comment, createdAt });
}

/** Who changed a text last, and when. */
export type Edited = {
	lastEditedAt: string | null;
	editor?: { __typename: string; login: string } | null;
};

/** As GitHub says that `login` changed a text last; `null`: it can't say who. */
export function edited(login: string | null, lastEditedAt = "2026-12-22T10:15:00Z"): Edited {
	return { lastEditedAt, editor: login === null ? null : { __typename: "User", login } };
}
