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

/** No commit takes a key back that got out: somebody has to replace it. */
const KEY = "(secret|token|password|credential|passphrase|(api|private|access|signing|ssh) key)s?\\b";
const GOT_OUT = new RegExp(
	[
		`(leak\\w*|expos\\w*|publish\\w*|logs|logged|logging|print\\w*|commit\\w*|reveal\\w*|sends?|sent|echo\\w*) ([\\w']+ ){0,4}${KEY}`,
		`${KEY} ([\\w']+ ){0,4}(leak|expos|publish|logged|printed|committed|revealed|public|hard-?coded|readable)`,
		`${KEY} ([\\w']+ ){0,3}(in|inside|on) ([\\w']+ ){0,2}(code|repository|history|log|page|commit|image|bundle)s?\\b`,
	].join("|"),
	"i",
);

/**
 * Whether a finding says in plain words that a key got out: a net below what its review has to say of it. Better a person
 * asked for nothing than a key that nobody replaces.
 */
export function tellsOfAKeyThatGotOut(text: string): boolean {
	return GOT_OUT.test(text);
}

export function tellsAWeakness(text: string): boolean {
	return WEAKNESS.test(text);
}

/** Why a text about work must not be posted, in a few words; `null`: it may. */
export function whyNotToPost(text: string, priv: Private, { weaknessIsPublic = false } = {}): string | null {
	const found = whatIsPrivateIn(text, priv);
	const mayTell = weaknessIsPublic || priv.isAmongUs === true;
	return found ?? (!mayTell && tellsAWeakness(text) ? "words about a weakness" : null);
}

export type Private = {
	/** The private list. Empty where the repository isn't public. */
	readonly words: readonly string[];
	readonly tickets: readonly Ticket[];
	/** What people wrote on cards. */
	readonly said: readonly string[];
	/** The repository is private: whoever reads about a weakness there can read the code that has it, too. */
	readonly isAmongUs?: boolean;
};

/** Why `text` must not be posted, in a few words; `null`: it may. */
export function whatIsPrivateIn(text: string, { words, tickets, said }: Private): string | null {
	if (new RegExp(SECRETS).test(text)) return "something that looks like a secret";
	const word = finderOf(words)(text);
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
		const find = finderOf([word]);
		return texts.filter(({ text }) => find(text) !== undefined).map(({ place }) => `${word}: ${place}`);
	});
}

/** With the sign for what can't be read: half a letter of an old file is no end of a word. */
const LETTER = "\\p{L}\\p{N}\\uFFFD";
const LETTERS = new RegExp(`[${LETTER}]+`, "gu");

/**
 * Answers which of `words` stands in a text as a whole word; `undefined`: none. It goes through a text once, however long
 * the list is. A list of private names is private itself, so this runs where Pi does, and never where agents work.
 */
export function finderOf(words: readonly string[]): (text: string) => string | undefined {
	const names = Map.groupBy(words.flatMap(nameIn), ({ letters }) => letters.join(""));
	const beginnings = new Set([...names.values()].flat().flatMap(({ letters }) => beginningsOf(letters)));
	return (text) => {
		const plain = text.normalize("NFC");
		/** Where a name may have begun, and its letters so far. */
		let begun: readonly { readonly at: number; readonly said: string }[] = [];
		for (const { 0: letters, index } of plain.matchAll(LETTERS)) {
			const next = folded(letters);
			const goingOn = begun.map(({ at, said }) => ({ at, said: said + next }));
			begun = [...goingOn, { at: index, said: next }].filter(({ said }) => beginnings.has(said));
			for (const { at, said } of begun) {
				const found = names.get(said)?.find((name) => name.standsAt(plain, at));
				if (found !== undefined) return found.word;
			}
		}
		return undefined;
	};
}

type Name = {
	readonly word: string;
	/** Its letters, folded, between all that is none. */
	readonly letters: readonly string[];
	/** Whether it is written in `text` with its first letter at `at`. */
	readonly standsAt: (text: string, at: number) => boolean;
};

function nameIn(listed: string): readonly Name[] {
	const word = listed.trim().normalize("NFC");
	const letters = word.match(LETTERS)?.map(folded);
	if (letters === undefined) return [];
	// Made when it is needed the first time: that takes a millisecond, and of a long list hardly one is.
	let pattern: RegExp | undefined;
	const standsAt = (text: string, at: number) => {
		pattern ??= patternOf(word);
		pattern.lastIndex = at;
		return pattern.test(text);
	};
	return [{ word, letters, standsAt }];
}

/** The same for all that a pattern without regard to case takes for the same, such as ß and ẞ, σ and ς, s and ſ. */
function folded(letters: string): string {
	return letters.toLowerCase().toUpperCase().toLowerCase().replaceAll("ς", "σ");
}

/**
 * A pattern that begins at the first letter; what the name has before it is looked for backwards. Between its pieces stands
 * whatever is no letter: a line's end, the mark of a comment, a hyphen, or nothing.
 */
function patternOf(word: string): RegExp {
	const first = word.search(LETTERS);
	const [before, from] = [word.slice(0, first), word.slice(first)].map(piecesOf);
	const isApart = /[\s_-]$/.test(word.slice(0, first)) && before !== "";
	return new RegExp(`(?<=(?<![${LETTER}])${before}${isApart ? BETWEEN : ""})${from}(?![${LETTER}])`, "iuy");
}

const BETWEEN = `[^${LETTER}]*`;

function piecesOf(text: string): string {
	const pieces = text.split(/[\s_-]+/).filter((piece) => piece !== "");
	return pieces.map((piece) => piece.replace(/[.[\]{}()*+?^$|\\/]/g, "\\$&")).join(BETWEEN);
}

function beginningsOf(letters: readonly string[]): readonly string[] {
	return letters.map((_, last) => letters.slice(0, last + 1).join(""));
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
