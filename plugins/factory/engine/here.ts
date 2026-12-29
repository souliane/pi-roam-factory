// Work that isn't on GitHub yet, as the rest of the engine sees it: as the pull request it would be. What was found in it
// stands there as comments, so whatever holds for a pull request holds for it, too.

import { createHash } from "node:crypto";
import { closing, newDescriptionIn } from "./description.ts";
import { ANSWER, withoutMarks } from "./marks.ts";
import { builtIn, type Reply, repliesIn } from "./reports.ts";
import type { Finding, FoundHere, Item, Run, Unsent, Verdict } from "./shapes.ts";
import { type Comment, fingerprintOf, type Issue, isPull, type Pull, type Repository, type Thread } from "./things.ts";

const MINE = "here-";

/** Whether the thread is something found here: GitHub has no word of it. */
export function isFoundHere(thread: string): boolean {
	return thread.startsWith(MINE);
}

/** `thing` as it would stand on GitHub with what `item` holds back; without anything, as it is. */
export function asItWouldBe({ unsent, branch }: Item, thing: Issue | Pull, repository: Repository): Issue | Pull {
	if (unsent === null) return thing;
	const by = (text: string): Comment => ({
		author: repository.viewer,
		trusted: true,
		text,
		at: unsent.at,
	});
	const found = unsent.found.map((each) => threadOf(each, by));
	const about = { title: unsent.title, body: unsent.text, head: unsent.commit ?? unsent.before ?? "" };
	if (isPull(thing))
		return { ...withAnswers(thing, unsent.answers, by, found), ...about, ...asUnchecked(thing, unsent) };
	return {
		kind: "pull",
		number: thing.number ?? 0,
		url: thing.url ?? "",
		...about,
		author: repository.viewer,
		trusted: true,
		ours: true,
		isUpdate: false,
		openedByFactory: true,
		handedOver: true,
		draft: false,
		branch: branch ?? "",
		isOwnBranch: true,
		base: unsent.base,
		...NOTHING_SAID,
		isEmpty: false,
		needsApproval: false,
		closes: thing.number === null ? [] : [thing.number],
		threads: found,
		remarks: [],
		answers: [],
		editedAt: null,
		leftAlone: null,
	};
}

const NOTHING_SAID = {
	checks: "none",
	redChecks: [],
	runningChecks: [],
	cancelledRuns: [],
	mergeState: "clean",
	changesRequested: false,
} as const;

/** GitHub's checks and its word on conflicts are about the commit it has, not about a newer one here. */
function asUnchecked({ head }: Pull, { commit }: Unsent): Partial<Pull> {
	return commit === null || commit === head ? {} : NOTHING_SAID;
}

function threadOf({ id, text, file, line, answer }: FoundHere, by: (text: string) => Comment): Thread {
	const comments = [by(text), ...(answer === null ? [] : [by(`${answer}\n\n${ANSWER}`)])];
	return { id, path: file ?? "", line, resolved: false, byFactory: true, comments };
}

function withAnswers(
	pull: Pull,
	said: readonly Reply[],
	by: (text: string) => Comment,
	found: readonly Thread[],
): Pull {
	const answerTo = (id: string) =>
		said.filter(({ thread }) => thread === id).map(({ text }) => by(`${text}\n\n${ANSWER}`));
	const answers = said.filter(({ thread }) => thread === null).map(({ text }) => by(text));
	return {
		...pull,
		threads: [
			...pull.threads.map((each) => ({ ...each, comments: [...each.comments, ...answerTo(each.id)] })),
			...found,
		],
		remarks: answers.length === 0 ? pull.remarks : pull.remarks.map((each) => ({ ...each, answered: true })),
		answers: [...pull.answers, ...answers],
	};
}

/** What a session handed in, before its commit is made. `thing`: as GitHub has it. */
export function handedIn(
	item: Item,
	run: Run,
	{ thing, before, base, now }: { thing: Issue | Pull; before: string | null; base: string; now: string },
): Unsent {
	const old = item.unsent;
	const kept = {
		before: old?.before ?? before,
		base: old?.base ?? base,
		at: old?.at ?? now,
		asks: null,
		allowed: null,
		read: null,
	};
	const built = builtIn(run);
	if (built?.kind === "pull request") {
		const text = withoutMarks(closing(built.text, thing.number === null ? [] : [thing.number]));
		return { ...kept, commit: null, title: built.title, text, answers: [], found: [] };
	}
	const said = repliesIn(run);
	const pull = isPull(thing) ? thing : null;
	const words = old ?? { title: thing.title, text: thing.body, answers: [], found: [] };
	return {
		...kept,
		commit: old?.commit ?? null,
		title: newTitleIn(run, pull) ?? words.title,
		text: newTextIn(run, item, words.text, pull),
		answers: together(
			words.answers,
			said.filter(({ thread }) => thread === null || !isFoundHere(thread)),
		),
		found: words.found.map((each) => ({
			...each,
			answer: said.findLast(({ thread }) => thread === each.id)?.text ?? null,
		})),
	};
}

/** The commit's message is the title. That of a pull request is public already, so a new one takes nothing back. */
function newTitleIn(run: Run, pull: Pull | null): string | null {
	const said = run.task === "ship" && pull === null ? run.report?.title : null;
	return (
		withoutMarks(said ?? "")
			.replace(/\s+/g, " ")
			.trim() || null
	);
}

function newTextIn(run: Run, item: Item, now: string, pull: Pull | null): string {
	if (pull !== null) return newDescriptionIn(run, item, { ...pull, body: now }) ?? now;
	const said = run.task === "ship" ? run.report?.description : null;
	const text = withoutMarks(said ?? "").trim();
	return text === "" ? now : closing(text, item.number === null ? [] : [item.number]);
}

/** A newer answer to the same takes the place of the one before: neither is on GitHub yet. */
function together(old: readonly Reply[], said: readonly Reply[]): readonly Reply[] {
	return [...old.filter(({ thread }) => !said.some((each) => each.thread === thread)), ...said];
}

/** Its commit is made, or there was none to make (`null`). A person's yes to an update holds for what our repair made of it. */
export function withCommit(item: Item, unsent: Unsent, commit: string | null, thing: Issue | Pull): Item {
	const isNew = commit !== null && commit !== unsent.before;
	const wasAllowed = isPull(thing) && item.shown === fingerprintOf({ ...thing, head: item.head ?? thing.head });
	return {
		...item,
		unsent: { ...unsent, commit },
		head: commit,
		...(wasAllowed && isNew ? { shown: fingerprintOf({ ...thing, head: commit }) } : {}),
		// New to GitHub isn't enough: of what isn't there yet, the commit a repair left as it was is new, too.
		...(isNew && commit !== item.repairedHead ? { tries: 0 } : {}),
		...(item.sentBack === "given" ? { sentBack: isNew ? "met" : "unchanged" } : {}),
	};
}

/** What its review found, instead of what the one before did: each says anew what holds. */
export function foundIn({ findings }: Pick<Verdict, "findings">): readonly FoundHere[] {
	return findings.filter(({ blocking, isPrivate }) => blocking && !isPrivate).map(foundHere);
}

function foundHere({ text, file, line }: Pick<Finding, "text" | "file" | "line">, at: number): FoundHere {
	return { id: `${MINE}${at + 1}`, text, file, line, answer: null };
}

/** What the factory's own look found, beside what is open already. */
export function withMore(found: readonly FoundHere[], text: string): readonly FoundHere[] {
	return [...found.filter(({ answer }) => answer === null), { text, file: null, line: null }].map(foundHere);
}

/** Over all that goes to GitHub with it: if one letter of that changes, nobody has read it. */
export function sumOf({ branch }: Pick<Item, "branch">, { commit, title, text, answers }: Unsent): string {
	return createHash("sha256")
		.update(JSON.stringify([commit, title, text, branch, answers]))
		.digest("hex");
}
