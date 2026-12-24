// What a question's card offers below itself. The app draws a question, its reason and its choices as plain text that
// can't be selected, so a Markdown link there would show its brackets and open nothing, and a name could only be typed off
// the screen. `ask` takes both out (their words stay in the text) and the card lists them: the links to click, and what
// the question and its reason have between backticks to copy.

import type { QuestionLink } from "./contract.ts";

/** The most links a card lists; one beyond them stays in its text as written. */
export const LINKS_MAX = 20;
/** The longest address, and the longest words a link is listed under. */
export const URL_MAX = 2000;
export const LABEL_MAX = 200;
/** The most texts a card offers to copy; one beyond them stays in its text as written. */
export const COPIES_MAX = 20;

// `[words](https://…)`, whose address may hold balanced parentheses, or a bare address.
const LINK = /\[([^[\]\n]+)\]\((https?:\/\/(?:[^\s()<>]|\([^\s()<>]*\))+)\)|https?:\/\/[^\s<>"'`[\]]+/g;
// Text between single backticks on one line. A longer run, such as a fenced block's, is matched first, up to the next run
// of its length, so that nothing inside it is taken for code.
const CODE = /(?<!`)(``+)(?!`)[\s\S]*?(?<!`)\1(?!`)|(?<!`)`([^`\n]+)`(?!`)/g;
/** Whichever comes first: what is between backticks is taken as written, a link there too. */
const CODE_OR_LINK = new RegExp(`${CODE.source}|${LINK.source}`, "g");
/**
 * What a card doesn't show and a copy would hold: zero widths, a turn of the writing direction, tags, fillers; and what a
 * terminal acts on, such as an escape code, a carriage return, which runs the line, and a tab. The engine of Factory has a
 * list for the texts it reads (`engine/marks.ts`), where line ends pass; this plugin can be installed alone, so it has its own.
 */
const UNSEEN =
	/[\p{Cc}\p{Cf}\p{Co}\p{Cn}\p{Zl}\p{Zp}]|[\u115F\u1160\u3164\uFFA0]|\u034F|[\uFE00-\uFE0F]|[\u{E0100}-\u{E01EF}]/u;
/** An emoji or a number in a box: what belongs to one is seen with it. */
const EMOJI =
	/(\p{Extended_Pictographic}[\uFE0E\uFE0F]?\p{EMod}?)(\u200D\p{Extended_Pictographic}[\uFE0E\uFE0F]?\p{EMod}?)*|[0-9#*]\uFE0F\u20E3/gu;
/** What ends a sentence rather than an address. */
const TRAILING = /[).,;:!?]+$/;

/**
 * Collects the links of the texts it reads, once per address, and what they have between backticks, once per text, and
 * gives each text back with a link's words and a code's text alone. A code with something in it that nobody sees is not
 * for copying: it stays as written. A choice is the answer as picked: it keeps its backticks, and only its links
 * are read.
 */
export function textReader() {
	const links: QuestionLink[] = [];
	const copies: string[] = [];
	const keep = (label: string, url: string): boolean => {
		if (links.some((link) => link.url === url)) return true;
		if (links.length === LINKS_MAX || url.length > URL_MAX) return false;
		links.push({ label: label.slice(0, LABEL_MAX), url });
		return true;
	};
	const link = (written: string, words: string | undefined, url: string | undefined) => {
		if (words !== undefined && url !== undefined) return keep(words, url) ? words : written;
		const address = written.replace(TRAILING, "");
		keep(address.replace(/^https?:\/\//, ""), address);
		return written;
	};
	const copy = (written: string, _run?: string, code?: string) => {
		if (code === undefined || code.trim() === "" || !isAsSeen(code)) return written;
		if (!copies.includes(code)) {
			if (copies.length === COPIES_MAX) return written;
			copies.push(code);
		}
		return code;
	};
	const readLinks = (text: string) => text.replace(LINK, link);
	const read = (text: string) =>
		text.replace(CODE_OR_LINK, (written: string, run?: string, code?: string, words?: string, url?: string) => {
			if (run !== undefined) return readLinks(written);
			if (code === undefined) return link(written, words?.replace(CODE, copy), url);
			// An address between backticks is one to click as well.
			readLinks(code);
			return copy(written, run, code);
		});
	return { read, readLinks, links, copies };
}

/** Whether whoever copies `text` from a card gets what the card shows, and nothing besides. */
export function isAsSeen(text: string): boolean {
	return !UNSEEN.test(text.replace(EMOJI, ""));
}

/** Whether `url` is an address a card may open. */
export function opens(url: string): boolean {
	return /^https?:\/\//.test(url) && URL.canParse(url);
}
