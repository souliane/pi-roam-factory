// What a change breaks on a page that a machine can see: cut off, too pale, out of the keyboard's reach. The script in
// the page counts before and after (`in-page.ts`), and what is more than before is new. In doubt it is not: a false alarm
// costs more than a fault that the next look finds.

/** What each fault is, in words of ours. The first three are the factory's own, the others axe-core's. */
const FAULTS = {
	sideways: "The page is wider than the screen and scrolls sideways",
	"cut-text": "Text is cut off, with no sign that there is more",
	"half-outside": "Something to press lies partly outside the screen",
	"color-contrast": "Text stands out too little from what is behind it",
	tabindex: "The Tab key takes another way than the page shows",
	"scrollable-region-focusable": "A part that scrolls can't be reached with the keyboard in every browser",
	"nested-interactive": "Something to press lies inside something else to press",
	"button-name": "A button has no name for a screen reader",
	"link-name": "A link has no name for a screen reader",
	label: "A field has no label",
} as const;

export type FaultRule = keyof typeof FAULTS;

/** An element on the way to a fault, as the page names it: a stranger's words. */
export type Step = { readonly element: string; readonly id: string; readonly classes: readonly string[] };

export type FoundFault = { readonly rule: string; readonly steps: readonly Step[] };

/** What the script answers. `width`: of the page, in pixels; `rounds`: it looks twice. */
export type Looked = { readonly width: number; readonly rounds: readonly (readonly FoundFault[])[] };

/** Faults of one kind that a page didn't have before the change; `at`: some of the places. */
export type NewFault = {
	readonly page: string;
	readonly width: number;
	readonly rule: string;
	readonly count: number;
	readonly at: readonly string[];
};

/** The most faults the script tells of in one round. With as many there may be more. */
export const MOST_FAULTS = 200;
const MOST_PLACES = 5;

type Page = Pick<NewFault, "page" | "width">;
type Counts = ReadonlyMap<string, number>;

export function newFaults({ page, width }: Page, before: Looked, after: Looked): readonly NewFault[] {
	if (before.rounds.some((round) => round.length >= MOST_FAULTS)) return [];
	return Object.keys(FAULTS).flatMap((rule) => {
		const former = placesOf(rule, before, Math.max);
		const now = placesOf(rule, after, Math.min);
		// A place that had it before may only be longer now, as a list is with more rows.
		const elsewhere = new Map([...now].filter(([place, times]) => times > 0 && (former.get(place) ?? 0) === 0));
		// And one that only moved is no more than before.
		const count = Math.min(sumOf(now) - sumOf(former), sumOf(elsewhere));
		const at = [...elsewhere.keys()].filter((place) => place !== "").slice(0, MOST_PLACES);
		return count <= 0 ? [] : [{ page, width, rule, count, at }];
	});
}

/** How often `rule` is broken at each place; `pick`: which of the rounds counts where they differ. */
function placesOf(rule: string, { rounds }: Looked, pick: (...counts: number[]) => number): Counts {
	const each = rounds.map((round) => round.filter((fault) => fault.rule === rule).map(({ steps }) => placeOf(steps)));
	return new Map(
		each.flat().map((place) => [place, pick(...each.map((all) => all.filter((other) => other === place).length))]),
	);
}

function sumOf(counts: Counts): number {
	return [...counts.values()].reduce((sum, count) => sum + count, 0);
}

/** So little that no sentence, link or mark fits: it goes to GitHub and to the agent that repairs it. */
const NAME = /^[A-Za-z][A-Za-z0-9_-]{0,30}$/;

/** Without positions, since they move with everything that stands before. */
function placeOf(steps: readonly Step[]): string {
	return steps
		.filter(({ element }) => NAME.test(element))
		.map(({ element, id, classes }) => {
			const own = classes.filter((name) => NAME.test(name));
			return [element, ...(NAME.test(id) ? [`#${id}`] : []), ...own.map((name) => `.${name}`)].join("");
		})
		.join(" > ");
}

/** A new fault in one line; the places are data, so they stand apart from the sentence. */
export function faultInWords({ page, width, rule, count, at }: NewFault): string {
	const what = Object.entries(FAULTS).find(([name]) => name === rule)?.[1] ?? rule;
	const places = at.length === 0 ? "" : ` Elements: ${at.map((place) => `\`${place}\``).join(", ")}.`;
	const name = page.replace(/[`\s<>[\]]+/g, " ").trim();
	return `${what}: ${count} more than before on \`${name}\`, ${width} wide. The factory's own check of the page found it.${places}`;
}
