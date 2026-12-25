// Posts what a repair session answers to findings, and the new text of a pull request that a repair or a review handed in.
// The sessions have no way of their own to write on GitHub.

import { isPublishedHere } from "./case-here.ts";
import { privateFor } from "./decide.ts";
import { foundSomethingPrivate, newDescriptionIn } from "./description.ts";
import { TASKS } from "./flow.ts";
import { askGraphql, sendRest } from "./gh.ts";
import { rewriteText } from "./github.ts";
import { hasItsAuthorLeft } from "./item.ts";
import { ANSWER, withoutMarks } from "./marks.ts";
import { tellsAWeakness, whyNotToPost } from "./privacy.ts";
import { REPLY } from "./questions.ts";
import { type Reply, repliesIn } from "./reports.ts";
import type { RunProgram } from "./run.ts";
import type { Item, Run, Seen, TickInput } from "./shapes.ts";
import type { Comment, Pull } from "./things.ts";
import { Trouble } from "./trouble.ts";

export type Posted = {
	/** How many were posted now. GitHub has to be read again after any. */
	readonly count: number;
	/** By item: why something its repair handed in was not posted. */
	readonly refused: ReadonlyMap<string, Trouble>;
	/** By item: what a person has to do on GitHub, since a review could not have it posted. That stops nothing. */
	readonly forPerson: ReadonlyMap<string, string>;
};

/** Each once, also when it is called again. */
export async function postWhatSessionsSay(run: RunProgram, given: TickInput, seen: Seen): Promise<Posted> {
	const { count, refused } = await postReplies(run, given, seen);
	const texts = await postDescriptions(run, given, seen);
	return { ...texts, count: count + texts.count, refused: new Map([...texts.refused, ...refused]) };
}

async function postDescriptions(run: RunProgram, given: TickInput, seen: Seen): Promise<Posted> {
	const refused = new Map<string, Trouble>();
	const forPerson = new Map<string, string>();
	let count = 0;
	for (const about of given.runs.flatMap((ended) => textsHandedInBy(ended, given, seen))) {
		const { item } = about;
		const why = await whyNotRewritten(run, { ...about, given, seen });
		if (why === null) count += 1;
		// The change itself passed: that its text is wrong holds nothing up.
		else if (item.state === "reviewing")
			forPerson.set(
				item.key,
				`The text of the pull request is wrong. What its review wrote instead isn't posted${why.message}`,
			);
		else refused.set(item.key, new Trouble(`The new text of its pull request isn't posted${why.message}`, why));
	}
	return { count, refused, forPerson };
}

type ToRewrite = NewText & { readonly given: TickInput; readonly seen: Seen };

/** `null`: it is posted. Else why not, as the end of a sentence that says so. */
async function whyNotRewritten(
	run: RunProgram,
	{ given, seen, item, pull, text, ended }: ToRewrite,
): Promise<Trouble | null> {
	if (foundSomethingPrivate(ended, item)) return ours(", since it also found something that isn't for the public.");
	const weaknessIsPublic = tellsAWeakness(`${pull.title}\n${pull.body}`);
	const found = whyNotToPost(text, privateFor(given, seen.repository), { weaknessIsPublic });
	if (found !== null) return ours(`: it holds ${found}.`);
	const refusal = await refusalOf(rewriteText(run, seen.repository, pull.number, text));
	return refusal === null ? null : new Trouble(`. ${refusal}`);
}

/** What our own look at a text says, before GitHub gets it. */
function ours(why: string): Trouble {
	return new Trouble(why, { isOurs: true });
}

/** Why GitHub doesn't take it and never will; `null`: it did. What may pass ends the tick, and all of it is tried again. */
async function refusalOf(posting: Promise<void>): Promise<string | null> {
	try {
		await posting;
		return null;
	} catch (error) {
		if (error instanceof Trouble && !error.retry) return error.message;
		throw error;
	}
}

type NewText = Omit<ToPost, "reply"> & { readonly text: string; readonly ended: Run };

function textsHandedInBy(ended: Run, given: TickInput, seen: Seen): readonly NewText[] {
	const about = workOf(ended, given, seen);
	const text = about === null ? null : newDescriptionIn(ended, about.item, about.pull);
	return about === null || text === null ? [] : [{ ...about, text, ended }];
}

async function postReplies(run: RunProgram, given: TickInput, seen: Seen): Promise<Omit<Posted, "forPerson">> {
	const refused = new Map<string, Trouble>();
	let count = 0;
	for (const { item, pull, reply } of given.runs.flatMap((ended) => handedInBy(ended, given, seen))) {
		const body = `${withoutMarks(reply.text)}\n\n${ANSWER}`;
		if (!isMissing(reply, body, pull, item.newestWord)) continue;
		const found = whyNotToPost(reply.text, privateFor(given, seen.repository));
		if (found !== null) refused.set(item.key, ours(`An answer of its session isn't posted: it holds ${found}.`));
		else {
			const refusal = await refusalOf(post(run, seen.repository.name, pull, reply.thread, body));
			if (refusal === null) count += 1;
			else refused.set(item.key, new Trouble(`An answer of its session isn't posted. ${refusal}`));
		}
	}
	return { count, refused };
}

/** What was said to a pull request's comments here, once it was read: each once, also when this is called again. */
export async function postAnswers(
	run: RunProgram,
	repository: string,
	pull: Pull,
	said: readonly Reply[],
	newestWord: string,
): Promise<void> {
	for (const { thread, text } of said) {
		const body = `${withoutMarks(text)}\n\n${ANSWER}`;
		if (isMissing({ thread, text }, body, pull, newestWord)) await post(run, repository, pull, thread, body);
	}
}

type ToPost = { readonly item: Item; readonly pull: Pull; readonly reply: Reply };

function handedInBy(ended: Run, given: TickInput, seen: Seen): readonly ToPost[] {
	const about = workOf(ended, given, seen);
	return about === null ? [] : repliesIn(ended).map((reply) => ({ ...about, reply }));
}

/** What a session worked on, as it is now; `null`: no pull request, not this commit of it, or its author lost write access. */
function workOf(ended: Run, given: TickInput, seen: Seen): Omit<ToPost, "reply"> | null {
	const item = given.items.find(({ key, state }) => key === ended.key && TASKS[state] === ended.task);
	const pull = seen.pulls.find(({ number }) => number === item?.number);
	const isStill = item !== undefined && pull !== undefined && ended.head === item.head;
	// In a public repository it is read here first, and goes out with the commit it belongs to.
	const isReadFirst = pull !== undefined && isPublishedHere({ isPublic: seen.repository.isPublic, thing: pull });
	return isStill && !isReadFirst && !hasItsAuthorLeft(item, pull) ? { item, pull } : null;
}

/**
 * Also `false` for a thread that isn't there or is closed. `newestWord`: when the newest of the words was written that its
 * repair was handed. The same few words may stand there from before, and then they answered an earlier one.
 */
function isMissing({ thread }: Reply, body: string, { threads, answers }: Pull, newestWord: string): boolean {
	const stands = (comments: readonly Comment[]) => comments.some(({ text, at }) => text === body && at > newestWord);
	if (thread === null) return !stands(answers);
	const found = threads.find(({ id }) => id === thread);
	return found !== undefined && !found.resolved && !stands(found.comments);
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
