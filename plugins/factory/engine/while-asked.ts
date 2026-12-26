// What the issues say now for whose work an agent waits for a person's answer: that may stand there by now.

import { textForAgents } from "./facts.ts";
import type { Seen, TickInput, TickOutput } from "./shapes.ts";

/**
 * Only what people with write access wrote and changed last. Of a changed title GitHub doesn't say whose it is, so that isn't
 * told.
 */
export function whileAsked(
	{ asking = [], items }: Pick<TickInput, "asking" | "items">,
	{ issues, pulls }: Pick<Seen, "issues" | "pulls">,
): NonNullable<TickOutput["whileAsked"]> {
	return asking.flatMap((key) => {
		const item = items.find((each) => each.key === key);
		if (item === undefined) return [];
		const closes = pulls.find(({ number }) => item.kind === "pull" && number === item.number)?.closes ?? [];
		const numbers = [...closes, ...(item.kind === "issue" ? [item.number] : [])];
		const its = issues.filter(
			({ number, trusted, isTheirWord }) => trusted && isTheirWord === true && numbers.includes(number),
		);
		const texts = its.map((issue) => ({ number: issue.number, body: textForAgents(issue) }));
		return texts.length === 0 ? [] : [{ key, issues: texts }];
	});
}
