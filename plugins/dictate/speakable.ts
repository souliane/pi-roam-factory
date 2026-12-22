// An answer's Markdown as sentences to say, handed out while it is still being written. Pure.
//
// A sentence is handed out once nothing written later can change it: its end is followed by a letter, or its block is
// over. Code blocks, tables, pictures and struck-out words are left out; an address is its site's name, a path its
// last piece.

import { Lexer, type MarkedToken, type Token, type Tokens } from "marked";

/** The longest piece handed out: a longer sentence is cut at a comma, else at a space. */
export const PIECE_MAX = 300;

/** The longest inline code that is said. */
const CODE_MAX = 40;

/** What may still turn into something else while its block is being written: code, a link, a tag, a table. */
const UNDECIDED = /[`[<|]|~~/;

/** Abbreviations whose dot ends no sentence, in lower case. One too many only joins two sentences. */
const ABBREVIATIONS = new Set(
	[
		"mr mrs ms dr prof st jr sr vs etc cf no nos fig approx dept inc ltd co corp vol pp ed est",
		"mme mlle mm env av apr p.ex ex chap art",
		"bzw usw nr str ca evtl ggf hr fr inkl zzgl vgl tel abs bspw",
		"sra srta ud uds pág núm avda",
		"sig dott ecc pag",
		"dhr mevr bijv nl",
	].flatMap((line) => line.split(" ")),
);

/** One text of an answer as it grows: `next` answers the sentences that became sayable since the last call. */
export class Speakable {
	readonly #segmenter: Intl.Segmenter;
	/** Where the text's first block that may still change starts. */
	#settled = 0;
	/** How many sentences from there on were handed out. */
	#given = 0;

	/** `language` (a tag) decides what ends a sentence; most writing systems need none. */
	constructor(language?: string) {
		this.#segmenter = new Intl.Segmenter(language, { granularity: "sentence" });
	}

	/** The sentences of `markdown`, the text so far, not handed out yet; `done`: it is written to its end. */
	next(markdown: string, done = false): string[] {
		const blocks = known(Lexer.lex(markdown.replace(/\r\n?/g, "\n").slice(this.#settled), { gfm: true }));
		const last = blocks.findLastIndex((block) => block.type !== "space");
		const over = blocks.slice(0, Math.max(last, 0));
		const settled = over.flatMap((block) => this.#block(block, true));
		const open = blocks.slice(Math.max(last, 0), last + 1).flatMap((block) => this.#block(block, done));
		const fresh = [...settled, ...open].slice(this.#given);
		this.#given = Math.max(this.#given, settled.length + open.length) - settled.length;
		this.#settled += over.reduce((length, block) => length + block.raw.length, 0);
		return fresh;
	}

	/** Passes over what `markdown` holds so far, a sentence begun included. */
	skip(markdown: string): void {
		const before = new Speakable(this.#segmenter.resolvedOptions().locale).next(markdown, true).length;
		const given = this.next(markdown).length;
		this.#given += before - given;
	}

	/** A block's sentences; `over`: nothing is added to it any more. */
	#block(token: MarkedToken, over: boolean): string[] {
		switch (token.type) {
			case "paragraph":
			case "heading":
			case "text": {
				const { text, cut } = words(token.tokens ?? [token], !over);
				return this.#sentences(text, over && !cut);
			}
			case "blockquote":
			case "list_item":
				return this.#blocks(token.tokens, over);
			case "list":
				return this.#list(token, over);
			default:
				return [];
		}
	}

	#blocks(tokens: readonly Token[], over: boolean): string[] {
		return known(tokens).flatMap((token, index) => this.#block(token, over || index < tokens.length - 1));
	}

	/** A list's sentences, each item's first with its number. */
	#list({ ordered, start, items }: Tokens.List, over: boolean): string[] {
		return items.flatMap((item, index) => {
			const [first, ...rest] = this.#block(item, over || index < items.length - 1);
			if (first === undefined) return [];
			return [ordered ? `${Number(start) + index}. ${first}` : first, ...rest];
		});
	}

	/** The sentences of plain `text`; without `over` only those nothing written after them can change. */
	#sentences(text: string, over: boolean): string[] {
		const plain = sayable(text);
		const sentences: string[] = [];
		let sentence = "";
		let at = 0;
		for (const { segment } of this.#segmenter.segment(plain)) {
			sentence += segment;
			at += segment.length;
			// Whether a dot ends a sentence shows with the next letter: lower case goes on.
			if (!over && !/\p{L}/u.test(plain.slice(at))) return sentences.flatMap(pieces);
			if (at < plain.length && goesOn(sentence)) continue;
			sentences.push(sentence);
			sentence = "";
		}
		return sentences.flatMap(pieces);
	}
}

/** `tokens` as marked's own: nothing here adds another kind. */
function known(tokens: readonly Token[]): readonly MarkedToken[] {
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: a token of another kind comes from an extension only, and none is used
	return tokens as readonly MarkedToken[];
}

/** Plain words; `cut`: more may come, and they end before a mark that isn't decided yet. */
type Words = { readonly text: string; readonly cut: boolean };

/** Inline `tokens` as plain words; `open`: more may come. */
function words(tokens: readonly Token[], open: boolean): Words {
	let text = "";
	for (const token of known(tokens)) {
		const said = wordsOf(token, open);
		text += said.text;
		if (said.cut) return { text, cut: true };
	}
	return { text, cut: false };
}

function wordsOf(token: MarkedToken, open: boolean): Words {
	switch (token.type) {
		case "br":
			return whole("\n");
		case "codespan":
			return whole(code(token.text));
		case "escape":
			return whole(unescaped(token.text));
		case "link":
			return isAddress(token) ? whole(site(token.href)) : words(token.tokens, open);
		case "strong":
		case "em":
			return words(token.tokens, open);
		case "text":
			return token.tokens === undefined ? plainWords(token.text, open) : words(token.tokens, open);
		default:
			return whole("");
	}
}

function whole(text: string): Words {
	return { text, cut: false };
}

/** Text without marks of its own, up to one that may still become something else. */
function plainWords(source: string, open: boolean): Words {
	const text = unescaped(source).replaceAll("\n", " ");
	const undecided = open ? text.search(UNDECIDED) : -1;
	return undecided < 0 ? whole(text) : { text: text.slice(0, undecided), cut: true };
}

/** Whether a link shows its address, not words. */
function isAddress({ text, autolink }: Tokens.Link): boolean {
	return autolink === true || /^(?:https?:\/\/|www\.)\S+$/.test(text);
}

/** An address as it is said: its site's name; a mail address whole. */
function site(href: string): string {
	if (href.startsWith("mailto:")) return href.slice("mailto:".length);
	return URL.canParse(href) ? new URL(href).hostname.replace(/^www\./, "") : "";
}

/** Inline code as it is said: a name or a short command; nothing for code proper. */
function code(source: string): string {
	const text = source.trim();
	if (/^https?:\/\/\S+$/.test(text)) return site(text);
	if (/^\S*\/\S*$/.test(text)) return lastPiece(text);
	const name = text.replace(/\(\)$/, "").replace(/^-+/, "");
	return name.length > CODE_MAX || /[{}()[\]=;<>|$\\"'*&]/.test(name) ? "" : name.replaceAll("_", " ");
}

/** A path's last piece, without a line number. */
function lastPiece(path: string): string {
	return (path.split("/").findLast((piece) => piece !== "") ?? "").replace(/(?::\d+(?:-\d+)?)+$/, "");
}

/** `text` without what only the eye reads: marks left over, pictures, footnote numbers, ids, long paths. */
function sayable(text: string): string {
	return text
		.replace(/\[\^?\d+\]/g, "")
		.replace(/\p{Extended_Pictographic}|[\u200d\ufe0f\u20e3\u{1f3fb}-\u{1f3ff}\u{1f1e6}-\u{1f1ff}]/gu, "")
		.replace(/\s*(?:→|⇒|->|=>)\s*/g, ", ")
		.replace(/(?<=[.!?…])\s+»(?=\s|$)/g, "»")
		.replace(/[*`]+|~~/g, "")
		.replace(/(^|\s)_+(?=\S)|(?<=\S)_+(?=\s|$)/g, "$1")
		.replace(/\S+/g, word)
		.replace(/[^\S\n]+/g, " ");
}

/** One word as it is said: a path as its last piece, an id (a commit, a UUID) not at all. */
function word(written: string): string {
	const [, before = "", core = "", after = ""] = /^([("'«„“[]*)(.*?)([)\]"'»”“.,;:!?…]*)$/su.exec(written) ?? [];
	if (/^(?=.*\d)(?=.*[a-f])[0-9a-f]{7,}$/i.test(core) || /^[0-9a-f]{8}-[0-9a-f-]{20,}$/i.test(core))
		return before + after;
	const path = /^(?:~|\.{1,2})?\/[^\s/]/.test(core) || /\/[^/]*\.[a-z]\w{0,7}(?::[\d:-]+)?$/i.test(core);
	return path ? before + lastPiece(core) + after : written;
}

/** Whether the dot at the end of `sentence` ends none: an abbreviation, an initial, a German date's day. */
function goesOn(sentence: string): boolean {
	if (sentence.endsWith("\n")) return false;
	const last = /(\S+)\.\s*$/.exec(sentence)?.[1]?.replace(/^[("'«„“[]+/, "");
	if (last === undefined) return false;
	return /^\d{1,2}$|(?:^|\.)\p{L}$/u.test(last) || ABBREVIATIONS.has(last.toLowerCase());
}

/** `sentence` tidied, in pieces of at most `PIECE_MAX`; none when it says nothing. */
function pieces(sentence: string): string[] {
	let rest = sentence
		.replace(/\(\s*\)/g, "")
		.replace(/\s+/g, " ")
		.replace(/ (?=[.,;:!?…](?:\s|$))/g, "")
		.trim();
	const out: string[] = [];
	while (rest.length > PIECE_MAX) {
		const at = cutAt(rest.slice(0, PIECE_MAX));
		out.push(rest.slice(0, at).trim());
		rest = rest.slice(at).trim();
	}
	return [...out, rest].filter((piece) => /[\p{L}\p{N}]/u.test(piece));
}

/** Where to cut `head`, a sentence's longest piece: after its last comma, else at its last space, else at its end. */
function cutAt(head: string): number {
	const comma = Math.max(...[", ", "; ", ": ", "、", "，", "；"].map((mark) => head.lastIndexOf(mark)));
	if (comma > 0) return comma + 1;
	const space = head.lastIndexOf(" ");
	return space > 0 ? space : PIECE_MAX;
}

const ENTITIES: Readonly<Record<string, string>> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", nbsp: " " };

/** `text` with the entities people write as the characters they stand for. */
function unescaped(text: string): string {
	return text.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (written, name: string) => ENTITIES[name] ?? written);
}
