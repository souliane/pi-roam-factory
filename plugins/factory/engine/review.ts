// Posts a review on GitHub, once, and closes the open findings of the earlier ones.

import { isAsItWasRead, mayBeMet } from "./comments-met.ts";
import { askGraphql, askRestPages, sendRest } from "./gh.ts";
import { readChangedLines } from "./github.ts";
import {
	ANSWER,
	FINDINGS_IN_TEXT,
	findingMark,
	isFinding,
	type ReviewMark,
	reviewMark,
	withoutMarks,
} from "./marks.ts";
import { looksInWords, picturesIn, postPictures } from "./pictures.ts";
import { type Private, tellsAWeakness, whatIsPrivateIn } from "./privacy.ts";
import { REPLY, RESOLVE_THREAD } from "./questions.ts";
import type { RunProgram } from "./run.ts";
import { type Finding, isPass, privateFindings, type ReviewToPost } from "./shapes.ts";
import { isFromATicket, openThreads, type Pull, type Repository, waitsForAnAnswer } from "./things.ts";
import { says, Trouble } from "./trouble.ts";

/** GitHub takes 65,536 characters. */
const LONGEST_TEXT = 60_000;

type Posting = {
	readonly priv: Private;
	/** The folder of the review, with its pictures; `null`: they don't go onto GitHub. */
	readonly folder: string | null;
};

/** Answers why its pictures are missing there, in one sentence; `null`: they are there, or there are none. */
export async function postReview(
	run: RunProgram,
	repository: Repository,
	review: ReviewToPost,
	{ priv, folder }: Posting,
): Promise<string | null> {
	const { pull, verdict, begun } = review;
	const mark: ReviewMark = { head: verdict.head, verdict: isPass(verdict) ? "pass" : "changes", begun };
	const place = `repos/${repository.name}/pulls/${pull.number}/reviews`;

	if (repository.isPublic) {
		await sayOnce(run, place, repository.viewer, mark);
		return null;
	}
	if (!(await isPosted(run, place, repository.viewer, mark))) {
		const changed = await readChangedLines(run, repository, pull.number);
		await send(run, { place, review, mark, priv, changed });
		if (!(await isPosted(run, place, repository.viewer, mark)))
			throw new Trouble(`GitHub took the review of #${pull.number}, but doesn't show it yet.`, { retry: true });
	}

	await closeEarlierFindings(run, review);
	await closeWhatIsMet(run, review, priv);
	if (folder === null || verdict.seen.length === 0 || !mayBeShown(review)) return null;
	return whyNot(showPictures(run, repository, review, folder));
}

/** GitHub hears that exactly this commit was read before it came there. */
export function sayThatItWasRead(run: RunProgram, { name, viewer }: Repository, { number, head }: Pull): Promise<void> {
	return sayOnce(run, `repos/${name}/pulls/${number}/reviews`, viewer, { head, verdict: "pass", begun: head });
}

/** In a public repository nobody has read what a reviewer writes, so these words are always the same. */
async function sayOnce(run: RunProgram, place: string, viewer: string, mark: ReviewMark): Promise<void> {
	if (await isPosted(run, place, viewer, mark)) return;
	const commit = mark.head.slice(0, 7);
	const body =
		mark.verdict === "pass"
			? `The factory reviewed ${commit}: nothing to change.`
			: `The factory reviewed ${commit} and found something to change. Whoever runs the factory has the review.\n\n${FINDINGS_IN_TEXT}`;
	await sendRest(run, "POST", place, {
		commit_id: mark.head,
		event: "COMMENT",
		body: `${body}\n\n${reviewMark(mark)}`,
	});
}

/** All or none: one that isn't what it should be may be no mistake. */
async function showPictures(
	run: RunProgram,
	repository: Repository,
	review: ReviewToPost,
	folder: string,
): Promise<void> {
	const files = await picturesIn(run, folder, review.verdict.seen);
	await postPictures(run, repository, review, folder, files);
}

/** Nothing of a stranger's change is run, and a picture could point at a weakness. */
function mayBeShown(review: ReviewToPost): boolean {
	return review.pull.trusted && !isAboutAWeakness(review);
}

async function closeEarlierFindings(run: RunProgram, { pull, begun }: ReviewToPost): Promise<void> {
	for (const thread of openThreads(pull)) {
		const isEarlier = thread.byFactory && !isFinding(thread.comments[0]?.text ?? "", begun);
		// What somebody wrote below it since is still to be answered.
		if (isEarlier && !waitsForAnAnswer(thread)) await askGraphql(run, RESOLVE_THREAD, { thread: thread.id });
	}
}

/** Each with what shows it, so that whoever wrote it can see why it was closed. */
async function closeWhatIsMet(run: RunProgram, { pull, verdict, begun }: ReviewToPost, priv: Private): Promise<void> {
	if (!(isPass(verdict) && pull.ours)) return;
	for (const { thread: id, place } of verdict.met) {
		const thread = pull.threads.find((each) => each.id === id);
		if (thread === undefined || !mayBeMet(thread) || !isAsItWasRead(thread, begun)) continue;
		const shown = whatIsPrivateIn(place, priv) === null ? `: ${withoutMarks(place)}` : ".";
		const body = `Met on ${verdict.head.slice(0, 7)}${shown}\n\n${ANSWER}`;
		await askGraphql(run, REPLY, { thread: id, body });
		await askGraphql(run, RESOLVE_THREAD, { thread: id });
	}
}

/** The review stands without its pictures, too. A failure that may pass is tried again. */
async function whyNot(attempt: Promise<void>): Promise<string | null> {
	try {
		await attempt;
		return null;
	} catch (error) {
		if (!(error instanceof Trouble) || error.retry) throw error;
		return error.message;
	}
}

function publicFindings({ verdict }: ReviewToPost): readonly Finding[] {
	return verdict.findings.filter(({ isPrivate }) => !isPrivate);
}

type ToSend = {
	readonly place: string;
	readonly review: ReviewToPost;
	readonly mark: ReviewMark;
	readonly priv: Private;
	/** The lines GitHub takes a comment on, as `file:line`. */
	readonly changed: ReadonlySet<string>;
};

async function send(run: RunProgram, { place, review, mark, priv, changed }: ToSend): Promise<void> {
	const findings = publicFindings(review);
	const words = [bodyOf(review, mark, findings), ...findings.map(({ text }) => text)].join("\n");
	const found = whatIsPrivateIn(words, priv);
	if (found !== null) throw new Trouble(`Its review isn't posted: it holds ${found}.`, { isOurs: true });

	const atLines = findings.filter(({ blocking, file, line }) => blocking && changed.has(`${file}:${line}`));
	const inText = findings.filter((finding) => !atLines.includes(finding));
	const comments = atLines.map(({ file, line, text }) => ({
		path: file,
		line,
		side: "RIGHT",
		body: `${cut(withoutMarks(text))}\n\n${findingMark(mark)}`,
	}));
	// A person can't approve or refuse their own pull request, so the review is always a comment.
	const about = { commit_id: mark.head, event: "COMMENT" };

	try {
		await sendRest(run, "POST", place, { ...about, body: bodyOf(review, mark, inText), comments });
	} catch (error) {
		if (!says(error, "HTTP 422") || comments.length === 0) throw error;
		// The change moved on since its lines were read; one wrong line refuses all comments.
		await sendRest(run, "POST", place, { ...about, body: bodyOf(review, mark, findings) });
	}
}

async function isPosted(run: RunProgram, place: string, viewer: string, mark: ReviewMark): Promise<boolean> {
	return (await askRestPages(run, `${place}?per_page=100`)).some(
		(review) =>
			review.at("user").maybe?.at("login").text === viewer && review.at("body").text.includes(reviewMark(mark)),
	);
}

/** Prose or a picture beside a weakness would point at it. */
function isAboutAWeakness(review: ReviewToPost): boolean {
	const { summary } = review.verdict;
	const prose = [summary, whatWasAsked(review), whatProvesIt(review), whatItWeakens(review), looksInWords(review)];
	return tellsAWeakness(prose.join("\n")) || hasSomethingToTell(review);
}

/** What holds nothing up is on the merge card, and here is no word of it. */
function hasSomethingToTell({ verdict }: ReviewToPost): boolean {
	return privateFindings(verdict).some((finding) => finding.blocking);
}

function bodyOf(review: ReviewToPost, mark: ReviewMark, inText: readonly Finding[]): string {
	const { summary, findings } = review.verdict;
	const isQuiet = isAboutAWeakness(review);
	const told = hasSomethingToTell(review);
	const prose = (text: string) => (isQuiet ? "" : withoutMarks(text));
	const blocking = findings.filter((finding) => finding.blocking && !finding.isPrivate).length;
	const result = mark.verdict === "changes" ? `${blocking || "something"} to change` : "nothing to change";
	const marks = [reviewMark(mark), ...(inText.some((finding) => finding.blocking) ? [FINDINGS_IN_TEXT] : [])];
	const parts = [
		`**${whatWasDone(review, mark.head.slice(0, 7))}: ${result}.**`,
		prose(summary),
		told ? "The owner was told something about it in private." : "",
		asList(
			"To change:",
			inText.filter((finding) => finding.blocking),
		),
		asList(
			"Worth a look, holds nothing up:",
			inText.filter(({ blocking, isForPerson }) => !blocking && !isForPerson),
		),
		asList(
			"For a person, since no commit can do it:",
			inText.filter(({ isForPerson }) => isForPerson),
		),
		prose(whatWasAsked(review)),
		prose(whatProvesIt(review)),
		prose(whatItWeakens(review)),
		prose(looksInWords(review)),
	];
	return [cut(parts.filter((part) => part !== "").join("\n\n")), marks.join("\n")].join("\n\n");
}

function whatWasDone({ isSecondLook, item, verdict: { checks } }: ReviewToPost, commit: string): string {
	if (!isSecondLook) return `The factory reviewed ${commit}`;
	const its = [
		...(item.sensitive.length > 0 ? ["security and money"] : []),
		...(checks.length > 0 ? ["whether less is checked after it"] : []),
	];
	return `A second look of the factory at ${commit}, for ${its.join(" and ")} alone`;
}

function cut(text: string): string {
	if (text.length <= LONGEST_TEXT) return text;
	const left = text.length - LONGEST_TEXT;
	return `${text.slice(0, LONGEST_TEXT).toWellFormed()}\n\n[Cut here: the review has ${left} more characters.]`;
}

function whatWasAsked({ pull, verdict: { asked } }: ReviewToPost): string {
	if (asked.length === 0) return "";
	// A ticket is private, so are its wishes.
	if (isFromATicket(pull))
		return `Done of what was asked: ${asked.filter(({ done }) => done).length} of ${asked.length}.`;
	const lines = asked.map(({ what, done, how }) => `- ${done ? "Done" : "Not done"}: ${what} (${how})`);
	return ["What was asked:", "", ...lines].join("\n");
}

function whatProvesIt({ pull, verdict: { proof, noProof } }: ReviewToPost): string {
	if (!pull.trusted)
		return "Nothing of this change was run: its author has no write access. It was judged by reading.";
	if (proof.length === 0) return noProof ? `No test proves it: ${noProof}` : "";
	const proving = proof.filter(({ failsWithout }) => failsWithout).map(({ test }) => `\`${test}\``);
	const guarding = proof
		.filter(({ failsWithout }) => !failsWithout)
		.map(({ test, guards }) => `- \`${test}\`${guards ? `: ${guards}` : ""}`);
	const lines = [`Fails without the change: ${proving.join(", ") || "no test"}.`];
	return [...lines, ...(guarding.length > 0 ? ["", "Passes with and without it:", "", ...guarding] : [])].join("\n");
}

function whatItWeakens({ item, isSecondLook, verdict: { reasons } }: ReviewToPost): string {
	if (isSecondLook || item.weakened.length === 0) return "";
	const lines = item.weakened.map(
		(what, i) => `- ${what} ${reasons[i] ? `Reason: ${reasons[i]}` : "No reason found."}`,
	);
	return ["What it changes about its own checks or packages:", "", ...lines].join("\n");
}

function asList(title: string, findings: readonly Finding[]): string {
	if (findings.length === 0) return "";
	return withoutMarks([title, "", ...findings.map((finding) => `- ${placeOf(finding)}${finding.text}`)].join("\n"));
}

function placeOf({ file, line }: Finding): string {
	if (!file) return "";
	return line ? `\`${file}:${line}\`: ` : `\`${file}\`: `;
}
