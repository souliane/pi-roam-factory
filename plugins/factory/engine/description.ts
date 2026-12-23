// The text of a pull request that the factory opened. It wrote it, so it keeps it right: a repair hands in a new one when
// the old one no longer holds, and so does a review that passes and finds nothing else wrong.

import { withoutMarks } from "./marks.ts";
import { type PullWords, verdictIn } from "./reports.ts";
import { type Item, isPass, privateFindings, type Run } from "./shapes.ts";
import type { Pull } from "./things.ts";

/** `text`, with the issues that a merge has to close. */
export function closing(text: string, issues: readonly number[]): string {
	const isNamed = (number: number) =>
		new RegExp(`\\b(close[sd]?|fix(e[sd])?|resolve[sd]?):? #${number}\\b`, "i").test(text);
	const missing = issues.filter((number) => !isNamed(number));
	if (missing.length === 0) return text;
	return [text.trimEnd(), "", ...missing.map((number) => `Closes #${number}`)].join("\n");
}

/**
 * The new text that a repair handed in, or a review with its pass; `null`: the old one stays. Only for a pull request that
 * the factory opened, and never over what a person wrote there while the session worked.
 */
export function newDescriptionIn(run: Run, item: Item, pull: Pull): PullWords["text"] | null {
	if (!pull.openedByFactory) return null;
	const said = withoutMarks(handedIn(run, item, pull) ?? "").trim();
	const isEditedMeanwhile = pull.editedAt !== null && Date.parse(pull.editedAt) > Date.parse(item.since);
	if (said === "" || isEditedMeanwhile) return null;
	const text = closing(said, pull.closes);
	return asOneText(text) === asOneText(pull.body) ? null : text;
}

/**
 * What a review wants changed comes from a repair, and with it the text: so of a review only a pass counts, and only of the
 * commit that is still the newest. A repair moves that itself.
 */
function handedIn(run: Run, item: Item, { head }: Pull): string | null | undefined {
	if (run.ended !== "finished") return null;
	if (run.task === "ship") return run.report?.description;
	if (run.task !== "review" || run.head !== head) return null;
	const read = verdictIn(run, item, false);
	return read.fault === undefined && isPass(read.value) ? run.report?.description : null;
}

/** Whether a review found something that isn't for the public: a text of its may tell it in words no list knows. */
export function foundSomethingPrivate(run: Run, item: Item): boolean {
	const read = run.task === "review" ? verdictIn(run, item, false) : null;
	return read !== null && read.fault === undefined && privateFindings(read.value).length > 0;
}

/** GitHub ends its lines in another way. */
function asOneText(text: string): string {
	return text.replaceAll("\r\n", "\n").trim();
}
