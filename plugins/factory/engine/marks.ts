// Hidden marks in what the factory writes on GitHub. A mark finds a text again; it never proves that a review passed.

const REVIEW = /<!-- factory:review head=(\S+) verdict=(pass|changes) begun=(\S+) -->/;
const FINDING = /<!-- factory:finding begun=(\S+) -->/;
const HIDDEN = /<!--[\s\S]*?(?:-->|$(?![\s\S]))/g;

/** Zero width, direction marks, tags and the like. Line breaks and tabs stay. */
const UNSEEN =
	/\p{Cf}|\p{Co}|\p{Cn}|[\u115F\u1160\u3164\uFFA0]|\u034F|[\uFE00-\uFE0F]|[\u{E0100}-\u{E01EF}]|(?![\n\r\t])\p{Cc}/gu;

export const ANSWER = "<!-- factory:answer -->";
export const FINDINGS_IN_TEXT = "<!-- factory:findings-in-text -->";

export type ReviewMark = {
	readonly head: string;
	readonly verdict: "pass" | "changes";
	/** When its session was started, as an ISO text. */
	readonly begun: string;
};

export function reviewMark({ head, verdict, begun }: ReviewMark): string {
	return `<!-- factory:review head=${head} verdict=${verdict} begun=${begun} -->`;
}

export function findingMark({ begun }: Pick<ReviewMark, "begun">): string {
	return `<!-- factory:finding begun=${begun} -->`;
}

export function isReview(text: string): boolean {
	return REVIEW.test(text);
}

/** `begun`: only of the review whose session was started then. */
export function isFinding(text: string, begun?: string): boolean {
	const found = FINDING.exec(text);
	return found !== null && (begun === undefined || begun === found[1]);
}

export function isAnswer(text: string): boolean {
	return text.includes(ANSWER);
}

/** A text as a person sees it: without hidden comments and without characters that nobody sees. */
export function visibleText(text: string): string {
	return text.replace(UNSEEN, "").replace(HIDDEN, "");
}

/** A text with a sign such as `⟨U+202E⟩` for each character that nobody sees: with them it can read otherwise than it runs. */
export function withSigns(text: string): string {
	return text.replace(
		UNSEEN,
		(each) => `⟨U+${(each.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, "0")}⟩`,
	);
}

export function withoutMarks(text: string): string {
	return text.replaceAll("<!--", "&lt;!--");
}
