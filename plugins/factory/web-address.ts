// Which addresses from GitHub or the engine become links.

/** `url` when it is a web page over https, else `undefined` (never a script or a file). */
export function webAddress(url: string | undefined): string | undefined {
	if (url === undefined || !URL.canParse(url)) return undefined;
	const parsed = new URL(url);
	return parsed.protocol === "https:" ? parsed.href : undefined;
}
