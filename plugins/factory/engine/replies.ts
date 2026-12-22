// Posts what a repair session answers to findings. The session has no way of its own to write on GitHub.

import { privateFor } from "./decide.ts";
import { askGraphql, sendRest } from "./gh.ts";
import { ANSWER, withoutMarks } from "./marks.ts";
import { whyNotToPost } from "./privacy.ts";
import { REPLY } from "./questions.ts";
import { type Reply, repliesIn } from "./reports.ts";
import type { RunProgram } from "./run.ts";
import type { Item, Run, Seen, TickInput } from "./shapes.ts";
import type { Pull } from "./things.ts";

export type Posted = {
	/** How many were posted now. GitHub has to be read again after any. */
	readonly count: number;
	/** By item: why an answer of it was not posted. */
	readonly refused: ReadonlyMap<string, string>;
};

/** Each once, also when it is called again. */
export async function postReplies(run: RunProgram, given: TickInput, seen: Seen): Promise<Posted> {
	const refused = new Map<string, string>();
	let count = 0;
	for (const { item, pull, reply } of given.runs.flatMap((ended) => handedInBy(ended, given, seen))) {
		const body = `${withoutMarks(reply.text)}\n\n${ANSWER}`;
		if (!isMissing(reply, body, pull)) continue;
		const found = whyNotToPost(reply.text, privateFor(given, seen.repository));
		if (found !== null) refused.set(item.key, `An answer of its session isn't posted: it holds ${found}.`);
		else {
			await post(run, seen.repository.name, pull, reply.thread, body);
			count += 1;
		}
	}
	return { count, refused };
}

type ToPost = { readonly item: Item; readonly pull: Pull; readonly reply: Reply };

/** The answers of a repair of the pull request as it is now; nothing of any other session. */
function handedInBy(ended: Run, given: TickInput, seen: Seen): readonly ToPost[] {
	const item = given.items.find(({ key, state }) => key === ended.key && state === "fixing");
	const pull = seen.pulls.find(({ number }) => number === item?.number);
	if (!item || !pull || ended.head !== item.head) return [];
	return repliesIn(ended).map((reply) => ({ item, pull, reply }));
}

/** Also `false` for a thread that isn't there or is closed. */
function isMissing({ thread }: Reply, body: string, { threads, answers }: Pull): boolean {
	if (thread === null) return !answers.some(({ text }) => text === body);
	const found = threads.find(({ id }) => id === thread);
	return found !== undefined && !found.resolved && !found.comments.some(({ text }) => text === body);
}

async function post(
	run: RunProgram,
	repository: string,
	{ number }: Pull,
	thread: string | null,
	body: string,
): Promise<void> {
	if (thread === null) await sendRest(run, "POST", `repos/${repository}/issues/${number}/comments`, { body });
	else await askGraphql(run, REPLY, { thread, body });
}
