/**
 * `data` as JSON in a block of its own, for an agent's message. The fence is longer than any row of backticks in it, so
 * nothing somebody wrote can end the block and be taken for the message itself.
 */
export function fencedData(data: unknown): string {
	return fencedText(JSON.stringify(data, null, 2), "json");
}

/** The same for a text that is read as it is; `language`: of what stands in it. */
export function fencedText(text: string, language = ""): string {
	const longest = Math.max(0, ...[...text.matchAll(/`+/g)].map(([ticks]) => ticks.length));
	const fence = "`".repeat(Math.max(3, longest + 1));
	return `${fence}${language}\n${text}\n${fence}`;
}
