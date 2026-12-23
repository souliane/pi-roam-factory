/**
 * `data` as JSON in a block of its own, for an agent's message. The fence is longer than any row of backticks in it, so
 * nothing somebody wrote can end the block and be taken for the message itself.
 */
export function fencedData(data: unknown): string {
	const text = JSON.stringify(data, null, 2);
	const longest = Math.max(0, ...[...text.matchAll(/`+/g)].map(([ticks]) => ticks.length));
	const fence = "`".repeat(Math.max(3, longest + 1));
	return `${fence}json\n${text}\n${fence}`;
}
