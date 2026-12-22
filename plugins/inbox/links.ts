// Links on a question's card. The app draws a question, its reason and its choices as plain text, so a Markdown link
// there would show its brackets and open nothing: `ask` takes the links out (their words stay in the text) and the card
// lists them, to be clicked.

import type { QuestionLink } from "./contract.ts";

/** The most links a card lists; one beyond them stays in its text as written. */
export const LINKS_MAX = 20;
/** The longest address, and the longest words a link is listed under. */
export const URL_MAX = 2000;
export const LABEL_MAX = 200;

// `[words](https://…)`, whose address may hold balanced parentheses, or a bare address.
const LINK = /\[([^[\]\n]+)\]\((https?:\/\/(?:[^\s()<>]|\([^\s()<>]*\))+)\)|https?:\/\/[^\s<>"'`[\]]+/g;
/** What ends a sentence rather than an address. */
const TRAILING = /[).,;:!?]+$/;

/** Collects the links of the texts it reads, once per address, and gives each text back with a link's words alone. */
export function linkReader(): { readonly read: (text: string) => string; readonly links: QuestionLink[] } {
	const links: QuestionLink[] = [];
	const keep = (label: string, url: string): boolean => {
		if (links.some((link) => link.url === url)) return true;
		if (links.length === LINKS_MAX || url.length > URL_MAX) return false;
		links.push({ label: label.slice(0, LABEL_MAX), url });
		return true;
	};
	const read = (text: string) =>
		text.replace(LINK, (written: string, words: string | undefined, url: string | undefined) => {
			if (words !== undefined && url !== undefined) return keep(words, url) ? words : written;
			const address = written.replace(TRAILING, "");
			keep(address.replace(/^https?:\/\//, ""), address);
			return written;
		});
	return { read, links };
}

/** Whether `url` is an address a card may open. */
export function opens(url: string): boolean {
	return /^https?:\/\//.test(url) && URL.canParse(url);
}
