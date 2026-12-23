// What may name the place that tells the AI allowance: the page says so while it is typed, the server refuses the rest.

/** The same as a pattern, for the wire. */
export const PLACE_PATTERN = "^$|^https?://[^\\s]+$|^~?/[^\\n]+$";

/** Whether `text` can name such a place; empty: none. */
export function namesAPlace(text: string): boolean {
	return new RegExp(PLACE_PATTERN).test(text) && (!text.startsWith("http") || URL.canParse(text));
}
