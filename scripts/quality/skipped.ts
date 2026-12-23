// Says at the end of a test run how many tests were skipped, in which files and why: a test nobody runs may be red for
// weeks. A reporter of Node's test runner; with `SKIPPED_TO` it also adds each to that file, a line of JSON each.

import { appendFile } from "node:fs/promises";
import { relative } from "node:path";
import type { TestEvent } from "node:test/reporters";

export type Skipped = { readonly file: string; readonly why: string };

/** One line for each file and reason; none when nothing was skipped. */
export function skippedWords(skipped: readonly Skipped[]): string {
	if (skipped.length === 0) return "";
	const counts = new Map<string, number>();
	for (const { file, why } of skipped) counts.set(`${file}: ${why}`, (counts.get(`${file}: ${why}`) ?? 0) + 1);
	const lines = [...counts].map(([what, count]) => `  ${count} in ${what}`);
	return `${skipped.length} skipped, so nobody knows whether they pass:\n${lines.join("\n")}\n`;
}

export default async function* report(events: AsyncIterable<TestEvent>): AsyncGenerator<string> {
	const skipped: Skipped[] = [];
	for await (const { type, data } of events) {
		if (type !== "test:pass" || data.skip === undefined || data.skip === false) continue;
		const file = relative(process.cwd(), data.file ?? "");
		skipped.push({ file, why: typeof data.skip === "string" && data.skip !== "" ? data.skip : "no reason given" });
	}
	const { SKIPPED_TO } = process.env;
	if (SKIPPED_TO !== undefined)
		await appendFile(SKIPPED_TO, skipped.map((each) => `${JSON.stringify(each)}\n`).join(""));
	yield skippedWords(skipped);
}

/** What the runs that wrote to a file skipped. */
export function skippedIn(text: string): readonly Skipped[] {
	return text
		.split("\n")
		.filter((line) => line !== "")
		.map((line): Skipped => JSON.parse(line));
}
