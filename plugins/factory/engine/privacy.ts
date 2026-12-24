// What must never get onto GitHub: secrets, weaknesses, words of the private list, what a private ticket says, and what a
// person wrote on a card.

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

/**
 * How gitleaks is asked: about what it is given, with its own rules alone. A comment beside a secret could tell it to look
 * away, and so could a file in the folder it is started in: so that is an empty one.
 */
export const GITLEAKS = ["stdin", "--ignore-gitleaks-allow", "--no-banner", "--redact", "--exit-code", "3"];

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
	/** What people wrote on cards. */
	readonly said: readonly string[];
};

/** Why `text` must not be posted, in a few words; `null`: it may. */
export function whatIsPrivateIn(text: string, { words, tickets, said }: Private): string | null {
	if (new RegExp(SECRETS).test(text)) return "something that looks like a secret";
	const word = wordsIn(words).find((each) => new RegExp(asWholeWords([each], "\\p{L}\\p{N}"), "iu").test(text));
	if (word !== undefined) return `the word “${word}” from the private list`;
	const passage = tickets.map((ticket) => quoted(text, ticket)).find((each) => each !== null);
	if (passage !== undefined) return `a passage of a private ticket: “${passage}”`;
	const own = repeated(text, passagesOfSaid(said));
	return own === null ? null : `a passage of what a person wrote on a card: “${own}”`;
}

/**
 * A refusal for everybody who sees the Board, and for the chats there, which may be signed in to GitHub: only whoever takes
 * the word or the passage out has to know it.
 */
export function withoutTheWord(why: string): string {
	return why
		.replace(/the word “[^”]*” from the private list/g, "a private word")
		.replace(/a word of the private list: “[^”]*”/g, "a private word")
		.replace(/(a passage of [^:“]*): “[^”]*”/g, "$1");
}

/** Where each of `words` stands in `texts`, as a whole word: “moonlight: src/cart.py:12”. Those that stand nowhere are left out. */
export function placesOf(
	words: readonly string[],
	texts: readonly { readonly place: string; readonly text: string }[],
): readonly string[] {
	return words.flatMap((word) => {
		const itself = new RegExp(asWholeWords([word], "\\p{L}\\p{N}"), "iu");
		return texts.filter(({ text }) => itself.test(text)).map(({ place }) => `${word}: ${place}`);
	});
}

/** For `grep -Ei`, one after the other: any of `words`, each as a whole word. With all in one, grep gives up on a long list. */
export function wordsForGrep(words: readonly string[]): readonly string[] {
	const all = wordsIn(words);
	const portions = Array.from({ length: Math.ceil(all.length / PORTION) }, (_, at) =>
		all.slice(at * PORTION, (at + 1) * PORTION),
	);
	return portions.map((portion) => asWholeWords(portion, "[:alnum:]"));
}

const PORTION = 250;

function wordsIn(list: readonly string[]): readonly string[] {
	return list.map((word) => word.trim()).filter((word) => /[\p{L}\p{N}]/u.test(word));
}

/** Between the pieces of a name stands whatever is no letter: a line's end, the mark of a comment, a hyphen, or nothing. */
function asWholeWords(words: readonly string[], letters: string): string {
	const names = words.map((word) => {
		const pieces = word.split(/[\s_-]+/).filter((piece) => piece !== "");
		return pieces.map((piece) => piece.replace(/[.[\]{}()*+?^$|\\/]/g, "\\$&")).join(`[^${letters}]*`);
	});
	return `(^|[^${letters}])(${names.join("|")})([^${letters}]|$)`;
}

/** The passage of `ticket` that `text` repeats; `null`: none. */
function quoted(text: string, ticket: Ticket): string | null {
	const parts = [ticket.unquotable === undefined ? ticket.title : "", ticket.unquotable ?? ticket.text];
	return repeated(text, parts.flatMap(passagesIn));
}

/** The one of `passages` that `text` repeats, in plain words; `null`: none. A net, no lock: what is said in other words passes. */
function repeated(text: string, passages: readonly string[]): string | null {
	const plain = ` ${plainWords(text).join(" ")} `;
	return passages.find((passage) => plain.includes(` ${passage} `)) ?? null;
}

/** What is given between marks, or as a quotation. */
const GIVEN = /```[\s\S]*?(?:```|(?![\s\S]))|`[^`\n]+`|"[^"\n]+"|“[^”\n]+”|„[^“”\n]+[“”]|«[^»\n]+»|^\s*>.*$/gm;

/**
 * The passages of `ticket` that no commit may repeat, in plain words. A ticket often says between marks what is to stand in
 * a file, so that may.
 */
export function passagesFor({ title, text, unquotable }: Ticket): readonly string[] {
	const parts = [unquotable === undefined ? title : "", unquotable ?? text];
	return [...new Set(parts.flatMap((part) => part.split(GIVEN)).flatMap(passagesIn))];
}

/** The passages of what people wrote on cards that nothing may repeat. What they give between marks may be used. */
export function passagesOfSaid(said: readonly string[]): readonly string[] {
	return said.flatMap((text) => passagesFor({ key: "", title: "", text }));
}

/** `text` whole, unless it is short, and each run of words that is too long to be shared by chance. */
function passagesIn(text: string): readonly string[] {
	const words = plainWords(text);
	const whole = words.length >= SHORTEST_WHOLE ? [words] : [];
	const runs = words.slice(LONGEST_SHARED).map((_, at) => words.slice(at, at + LONGEST_SHARED + 1));
	return [...whole, ...runs].map((passage) => passage.join(" "));
}

function plainWords(text: string): readonly string[] {
	return text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
}
