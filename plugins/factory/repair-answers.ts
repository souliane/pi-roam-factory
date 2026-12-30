// A repair's report is taken only with an answer to each comment its session was given, asked while its agent can mend it.

import { visibleText } from "./engine/marks.ts";
import type { Reply } from "./engine/reports.ts";
import { factsOf } from "./session-facts.ts";
import { incomplete } from "./verdict.ts";

/** As much of a comment as tells which one is meant. */
function firstWords(text = ""): string {
	return `“${visibleText(text).replace(/\s+/g, " ").trim().slice(0, 80).toWellFormed()}”`;
}

/** Refuses `answers` while a comment in `facts` has none, or while one is to a thread that isn't there. */
export function mustAnswer(answers: readonly Pick<Reply, "thread">[], facts: string | null): void {
	// Without a run at work there are none, and keeping the report says that the work is over.
	const { findings, remarks = [] } = factsOf({ facts: facts ?? "{}" });
	const answered = new Set(answers.map(({ thread }) => thread));
	const lines = (findings ?? [])
		.filter(({ thread }) => !answered.has(thread))
		.map(({ thread, comments }) => `No answer for \`thread\` "${thread}": ${firstWords(comments?.[0]?.text)}`);
	if (remarks.length > 0 && !answered.has(null)) {
		const said = remarks.map(({ text }) => firstWords(text)).join(", ");
		lines.push(`No answer with \`thread\` null, one for all of the \`remarks\`: ${said}`);
	}
	// Facts that an earlier version wrote may not say which threads there are.
	if (findings !== undefined) {
		const there = new Set<string | null>([null, ...findings.map(({ thread }) => thread)]);
		for (const thread of [...answered].filter((each) => !there.has(each)))
			lines.push(`\`thread\` "${thread}" isn't one of the facts' \`findings\`: leave that answer out.`);
	}
	if (lines.length === 0) return;
	lines.push("If you changed nothing for one, answer that, too: “Not changed: ” and why.");
	throw incomplete(["`answers` doesn't fit the facts.", ...lines].join("\n"));
}
