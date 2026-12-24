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

// `[words](https://…)`, whose address may hold balanced parentheses, or a bare address. An address ends at a gap one
// sees: `\s` takes some characters nobody sees, too, and an address that holds one is to be refused, not cut short there.
const LINK =
	/\[([^[\]\n]+)\]\((https?:\/\/(?:[^\t\n\r\p{Zs}()<>]|\([^\t\n\r\p{Zs}()<>]*\))+)\)|https?:\/\/[^\t\n\r\p{Zs}<>"'`[\]]+/gu;
// Text between single backticks on one line. A longer run, such as a fenced block's, is matched first, up to the next run
// of its length, so that nothing inside it is taken for code.
const CODE = /(?<!`)(``+)(?!`)[\s\S]*?(?<!`)\1(?!`)|(?<!`)`([^`\n]+)`(?!`)/g;
/** Whichever comes first: what is between backticks is taken as written, a link there too. */
const CODE_OR_LINK = new RegExp(`${CODE.source}|${LINK.source}`, "gu");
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
/** What words that are an address begin with: a scheme, perhaps, then all up to a gap, which starts with a host's name. */
const NAMED = /^[^\p{L}\p{N}]*(https?:(?=\S)[/\\]*|[a-z][a-z\d+.-]*:\/\/)?(([\p{L}\p{M}\p{N}_.%-]*)\S*)/iu;
/** A user before a host, as in `git@github.com`: a plain word, which is no host's name, at the only `@` before a path. */
const USER = /^[\p{L}\p{N}_-]+@(?![^/\\?#]*@)/u;
/** A user and a host, also before the path that git writes after a colon, where `URL` wants a port. */
const USER_AT_HOST = /^[^/\\?#:@]+@[^/\\?#:@]+/;
/** What closes words around an address, or ends their sentence, and belongs to no host's name. */
const CLOSING = /[^\p{L}\p{M}\p{N}%-]+$/u;
/** A dotted name with letters at its end, or IPv4. A file such as `links.ts` is none: no web address ends like that. */
const HOST_NAME =
	/^(?:[\p{L}\p{M}\p{N}_-]+\.)+(?!(?:css|html|js|json|jsx|lock|toml|ts|tsx|txt|yaml|yml)\.?$)(?:\p{L}{2,}|xn--[a-z\d-]+)\.?$|^\d+(?:\.\d+){3}$/iu;
const IPV4 = /^\d+(?:\.\d+){3}$/;
/** What a cut may leave of a character at its end: a joiner, a variation selector, half of a surrogate pair. */
const CUT_SHORT = /[\u200D\uFE0F\uD800-\uDBFF]+$/;

/**
 * Collects the links of the texts it reads, once per address, and what they have between backticks, once per text, and
 * gives each text back with a link's words and a code's text alone. A link or a code with something in it that nobody
 * sees is not for the card: it stays as written. A choice is the answer as picked: it keeps its backticks, and only its
 * links are read.
 */
export function textReader() {
	const links: QuestionLink[] = [];
	const copies: string[] = [];
	const keep = (words: string, url: string): boolean => {
		const listed = listedAs({ label: words, url });
		if (listed === undefined) return false;
		if (links.some((link) => link.url === url)) return true;
		if (links.length === LINKS_MAX || url.length > URL_MAX) return false;
		links.push(listed);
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

/**
 * `link` as a card lists it: under its address when its words name another host, and not at all when its words or its
 * address hold something nobody sees, or no card may open it.
 */
export function listedAs({ label, url }: QuestionLink): QuestionLink | undefined {
	if (!isAsSeen(label) || !isAsSeen(url) || !opens(url)) return undefined;
	const to = new URL(url);
	const shown = namesAnotherHost(label, to) ? `${to.host}${to.pathname}${to.search}${to.hash}` : label;
	return { label: cut(shown), url };
}

/** Whether `words` are an address, or begin like one, and name another host than `url` leads to. */
function namesAnotherHost(words: string, url: URL): boolean {
	const [, scheme, address = "", first = ""] = NAMED.exec(words) ?? [];
	const name = first.replace(CLOSING, "");
	const whole = address.replace(CLOSING, "");
	const to = hostName(url);
	// Both count: before an `@` stands what the words begin like, unless it is a user, and after it the host they lead to
	// as an address.
	const begins = USER.test(whole) ? whole : name;
	if (scheme !== undefined || HOST_NAME.test(name)) return [begins, whole].some((named) => hostOf(named) !== to);
	// `user@host` is an address and begins like none. Only words with an `@` are read whole: without one, a sentence with
	// `。` in it would be a host, too. A number is read as IPv4, `lodash@4.17.21` as 4.17.0.21, so that counts only where
	// it is written out.
	const host = hostOf(whole);
	return whole.includes("@") && host !== to && HOST_NAME.test(host) && (!IPV4.test(host) || whole.includes(host));
}

/** The host that `address` has when read with `https://` before it, as it is compared; empty when it can't be read. */
function hostOf(address: string): string {
	let read = `https://${address}`;
	if (!URL.canParse(read)) read = `https://${USER_AT_HOST.exec(address)?.[0] ?? ""}`;
	return URL.canParse(read) ? hostName(new URL(read)) : "";
}

/** A URL's host name as it is compared: a dot at its end changes nothing. */
const hostName = ({ hostname }: URL) => hostname.replace(/\.$/, "");

/** `label` as long as a card lists it, without what is left of a character cut in two. */
function cut(label: string): string {
	return label.length <= LABEL_MAX ? label : label.slice(0, LABEL_MAX).replace(CUT_SHORT, "");
}

/** Whether `url` is an address a card may open. */
export function opens(url: string): boolean {
	return /^https?:\/\//.test(url) && URL.canParse(url);
}
