// A comment that a person wrote on a line, was answered, and is met by now. Until it is resolved it holds the merge, and nobody
// thinks of doing that. A review that passed may name it, with the place that shows it; then the factory resolves it. What
// waits, asks or sets a condition is the person's, and only a part of that shows in the words: the rest is the reviewer's to see.

import { isAnswer } from "./marks.ts";
import { type Comment, type Thread, trustedComments } from "./things.ts";

/**
 * What holds a comment open by its words, in the two languages in which they were met. A bare "once" or "after" stands in most
 * comments that are wishes; beside the merge, an issue's number or the one who writes it is a condition. One held for nothing
 * costs a person a press, one that is missed a merge.
 */
const HOLDS: readonly RegExp[] = [
	/\b(wait|not yet|before (you |we |the |it is )?merg\w*|warte\w*|nicht mergen|noch nicht)\b|^\s*stop\b/im,
	/\bhold (this|it|that|on|off|the merge)\b|\bon hold\b/i,
	/\b(keep|leave|stay\w*) (it |this |that )?open\b|\boffen (lassen|halten)\b/i,
	/\b(do not|don['’]?t|never|must not|should not|shouldn['’]?t|not) (yet )?(merge|ship|close|resolve|land|release|deploy|go (live|out))\b/i,
	/\bmerg\w*\b[^.\n]{0,60}\b(once|until|till|after|when|only|unless|if|nach|erst|wenn|sobald|bis)\b/i,
	/\b(once|until|till|after|when|only|unless|if|nach|erst|wenn|sobald|bis)\b[^.\n]{0,60}\bmerg\w*\b/i,
	/\b(once|until|till|after|when|sobald|wenn|nach|bis) #\d+/i,
	/\b(ask|show|tell|ping) me\b|\blet me (see|check|look|know|try|test|think)\b|\b(frag|zeig|sag) (mich|mir)\b/i,
	/\bi(['’]d like| want| need| have)(ed)? to (see|look|check|test|try|think|read)\b/i,
	/\b(once|until|till|after|before) i\b|\b(wenn|bis|sobald) ich\b/i,
	/\berst (wenn|nach|mal|ab|im|am)\b/i,
	// A question, wherever it stands: what is meant by it is theirs to say. In an address it is none.
	/\?(?=["”')\]*_\s]|$)/m,
];

/** Whether a review may say that it is met: a person's, answered, and none that holds, asks or was written on since. */
export function mayBeMet(thread: Thread): boolean {
	const said = trustedComments(thread);
	const last = said.at(-1);
	// Somebody without write access wrote in it, too: no agent gets that to read, and it would be closed with the rest.
	if (said.length < thread.comments.length) return false;
	if (thread.resolved || thread.byFactory || last === undefined || !isAnswer(last.text)) return false;
	const theirs = said.filter(({ text }) => !isAnswer(text));
	return theirs.length > 0 && !theirs.some(({ text }) => HOLDS.some((sign) => sign.test(text)));
}

/** Whether all of it was there when the review began: its reviewer has judged nothing newer. */
export function isAsItWasRead({ comments }: { readonly comments: readonly Comment[] }, begun: string): boolean {
	return comments.every(({ at }) => Date.parse(at) <= Date.parse(begun));
}
