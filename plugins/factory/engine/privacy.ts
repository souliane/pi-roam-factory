// What must never get onto GitHub: secrets, weaknesses, words of the private list, and what a private ticket says.

import type { Ticket } from "./shapes.ts";

/** Words in a row that a text may share with a ticket. More is a quotation. */
const LONGEST_SHARED = 7;
/** A title or a whole ticket of fewer words says what anybody would say of the change. */
const SHORTEST_WHOLE = 6;

/** Secrets that show by their form. Both JavaScript and `grep -E` read these. */
export const SECRETS = [
	"gh[pousr]_[A-Za-z0-9]{36}",
	// The key of a GitHub App: its number, then a signed text of no fixed length.
	"ghs_[0-9]+_[A-Za-z0-9_-]{20,}",
	"github_pat_[A-Za-z0-9_]{60,}",
	"glpat-[A-Za-z0-9_-]{20}",
	"npm_[A-Za-z0-9]{36}",
	"xox[abprs]-[A-Za-z0-9-]{20,}",
	"sk-(ant|proj)-[A-Za-z0-9_-]{20,}",
	"AKIA[0-9A-Z]{16}",
	"AIza[0-9A-Za-z_-]{35}",
	"-----BEGIN [A-Z ]*PRIVATE KEY-----",
].join("|");

/** For the case that a review forgets to say so. Better one finding too many in private than one too many in public. */
const WEAKNESS = new RegExp(
	[
		"vulnerab|exploit|\\b(XSS|CSRF|SSRF|RCE)\\b|cross-site|path traversal|privilege escalation",
		"(sql|code|command|shell|html|script|template|prompt) injection|(auth\\w*|login|permission) bypass",
		"security (hole|issue|flaw|weakness|risk|bug|problem)",
		"(leak|expos)\\w* (\\w+ ){0,3}(secret|token|password|credential|api key|private key|personal data|customer)",
		"(secret|token|password|credential|personal data)\\w* (\\w+ ){0,3}(leak|expos)",
	].join("|"),
	"i",
);

export function tellsAWeakness(text: string): boolean {
	return WEAKNESS.test(text);
}

/** Why a text about work must not be posted, in a few words; `null`: it may. */
export function whyNotToPost(text: string, priv: Private, { weaknessIsPublic = false } = {}): string | null {
	const found = whatIsPrivateIn(text, priv);
	return found ?? (!weaknessIsPublic && tellsAWeakness(text) ? "words about a weakness" : null);
}

export type Private = {
	/** The private list. Empty where the repository isn't public. */
	readonly words: readonly string[];
	readonly tickets: readonly Ticket[];
};

/** Why `text` must not be posted, in a few words; `null`: it may. */
export function whatIsPrivateIn(text: string, { words, tickets }: Private): string | null {
	if (new RegExp(SECRETS).test(text)) return "something that looks like a secret";
	const word = wordsIn(words).find((each) => new RegExp(asWholeWords([each], "\\p{L}\\p{N}"), "iu").test(text));
	if (word !== undefined) return `the word “${word}” from the private list`;
	const passage = tickets.map((ticket) => quoted(text, ticket)).find((each) => each !== null);
	return passage === undefined ? null : `a passage of a private ticket: “${passage}”`;
}

/** For `grep -Ei`: any of `words`, each as a whole word. `null`: there are none. */
export function wordsForGrep(words: readonly string[]): string | null {
	return wordsIn(words).length === 0 ? null : asWholeWords(wordsIn(words), "[:alnum:]");
}

function wordsIn(list: readonly string[]): readonly string[] {
	return list.map((word) => word.trim()).filter((word) => word !== "");
}

function asWholeWords(words: readonly string[], letters: string): string {
	const plain = words.map((word) => word.replace(/[.[\]{}()*+?^$|\\/]/g, "\\$&"));
	return `(^|[^${letters}])(${plain.join("|")})([^${letters}]|$)`;
}

/** The passage of `ticket` that `text` repeats, in plain words; `null`: none. A net, no lock: what is said in other words passes. */
function quoted(text: string, ticket: Ticket): string | null {
	const said = ` ${plainWords(text).join(" ")} `;
	const holds = (passage: readonly string[]) => said.includes(` ${passage.join(" ")} `);
	const words = plainWords(ticket.unquotable ?? ticket.text);
	const title = ticket.unquotable === undefined ? plainWords(ticket.title) : [];
	const whole = [title, words].find((all) => all.length >= SHORTEST_WHOLE && holds(all));
	if (whole !== undefined) return whole.join(" ");
	const start = words.findIndex((_, at) => at + LONGEST_SHARED < words.length && holds(passageAt(words, at)));
	return start === -1 ? null : passageAt(words, start).join(" ");
}

function passageAt(words: readonly string[], start: number): readonly string[] {
	return words.slice(start, start + LONGEST_SHARED + 1);
}

function plainWords(text: string): readonly string[] {
	return text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
}
