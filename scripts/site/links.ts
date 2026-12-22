// The links and headings of a Markdown text, as GitHub reads them. Pure.

/** Code, in which nothing is a link: a fenced block, or a piece between backticks. */
const CODE = /(^ *```[\s\S]*?^ *```|`[^`\n]*`)/m;

/** `](target)` in Markdown; `src`, `srcset` and `href` in HTML. */
const LINK = /(\]\(|\b(?:src|srcset|href)=")([^\s)"]+)/g;

/** `text` with each link's target replaced by what `change` makes of it. */
export function withLinks(text: string, change: (target: string) => string): string {
	return text
		.split(CODE)
		.map((piece, at) =>
			at % 2 === 1 ? piece : piece.replace(LINK, (_, before: string, target: string) => before + change(target)),
		)
		.join("");
}

/** The target of each link in `text`. */
export function linksIn(text: string): readonly string[] {
	const found: string[] = [];
	withLinks(text, (target) => {
		found.push(target);
		return target;
	});
	return found;
}

/** What comes after `#` in a link to each heading of `text`. */
export function anchorsIn(text: string): ReadonlySet<string> {
	const anchors = new Set<string>();
	for (const [, heading = ""] of text.replace(/^ *```[\s\S]*?^ *```/gm, "").matchAll(/^#{1,6} +(.+)$/gm)) {
		const plain = heading.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").toLowerCase();
		const anchor = plain.replace(/[^\p{L}\p{N}\s_-]/gu, "").replace(/\s/g, "-");
		let own = anchor;
		for (let again = 1; anchors.has(own); again++) own = `${anchor}-${again}`;
		anchors.add(own);
	}
	return anchors;
}
