// Whether a loop has an older text of a ready-made one, and what it reads with today's. It doesn't store which it began
// as: its text is the only sign, paragraph by paragraph.

import { FORMER, TEMPLATES } from "./templates.generated.ts";

const paragraphsOf = (text: string) => text.trim().split(/\n(?:[ \t]*\n)+/);

/** Every shipped text with today's of its loop, and whether a step from it to that one does more by itself. */
const SHIPPED = Object.entries(TEMPLATES).flatMap(([name, now]) => {
	const former = FORMER[name] ?? [];
	return [...former, { text: now }].map(({ text }, at) => ({
		old: paragraphsOf(text),
		today: paragraphsOf(now),
		isToday: at === former.length,
		more: former.slice(at).some(({ more }) => more),
	}));
});

/** Today's text with the paragraphs `mine` has beside `old`; `undefined`: not all of `old` is there, in its order. */
function withAdded(mine: readonly string[], { old, today }: (typeof SHIPPED)[number]): string | undefined {
	const all = [...today];
	let passed = 0;
	for (const paragraph of mine) {
		if (paragraph === old[passed]) passed += 1;
		else if (!today.includes(paragraph)) {
			// After as many shipped paragraphs as before; only what stood last comes last.
			const place = passed === old.length ? today.length : Math.min(passed, today.length - 1);
			all.splice(place + all.length - today.length, 0, paragraph);
		}
	}
	return passed === old.length ? all.join("\n\n") : undefined;
}

/** A newer text for `instruction`. `says`: what a person is told; without it the loop takes `text` unasked. */
export function newerOf(instruction: string): { text: string; says?: "newerStays" | "newerDoesMore" } | undefined {
	const mine = paragraphsOf(instruction);
	// The longest shipped text that is all there is the one the loop has; of two as long, the newer.
	for (const each of SHIPPED.toReversed().toSorted((a, b) => b.old.length - a.old.length)) {
		const text = withAdded(mine, each);
		if (text === undefined) continue;
		if (each.isToday) return undefined;
		return each.more ? { text, says: "newerDoesMore" } : { text };
	}
	// A shipped paragraph was changed. Only one of theirs that today's text no longer has shows that there is a newer one.
	const outdated = ({ old, today }: (typeof SHIPPED)[number]) =>
		old.filter((paragraph) => mine.includes(paragraph) && !today.includes(paragraph)).length;
	const [near] = SHIPPED.filter(outdated).toSorted((a, b) => outdated(b) - outdated(a));
	return near && { text: near.today.join("\n\n"), says: near.more ? "newerDoesMore" : "newerStays" };
}
