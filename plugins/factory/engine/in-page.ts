// What the factory looks for in a page itself. This runs as text in the reviewer's browser (`page-script.ts` puts it behind
// axe-core), so it imports nothing but types and sits in functions alone. Everything it answers is a stranger's word: the
// page can change all it uses.

import type { FaultRule, FoundFault, Step } from "./page-faults.ts";

type Axe = {
	run: (
		context: Document,
		options: object,
	) => Promise<{ violations: { id: string; nodes: { element?: Element | null }[] }[] }>;
};

/** Twice, some time apart: what is only there while the page loads or moves is no fault. */
export async function lookedThrough(axe: Axe): Promise<string> {
	// A font whose server never answers would hold it up for ever.
	await Promise.race([document.fonts.ready, passed(3000)]);
	const first = await lookOnce(axe);
	await passed(2000);
	const rounds = [first, await lookOnce(axe)];
	return JSON.stringify({ width: document.documentElement.clientWidth, rounds });
}

function passed(ms: number): Promise<unknown> {
	return new Promise((done) => setTimeout(done, ms));
}

async function lookOnce(axe: Axe): Promise<FoundFault[]> {
	const rules = [
		"color-contrast",
		"tabindex",
		"scrollable-region-focusable",
		"nested-interactive",
		"button-name",
		"link-name",
		"label",
	] satisfies FaultRule[];
	const { violations } = await axe.run(document, {
		runOnly: { type: "rule", values: rules },
		resultTypes: ["violations"],
		elementRef: true,
		iframes: false,
	});
	const theirs = violations.flatMap(({ id, nodes }) =>
		nodes.flatMap(({ element }) => (element ? [{ rule: id, steps: stepsTo(element) }] : [])),
	);
	return [...theirs, ...cutOff()].slice(0, 200);
}

function cutOff(): FoundFault[] {
	const shown = [...document.body.querySelectorAll("*")].filter((each) => each.checkVisibility());
	const found = (rule: FaultRule, elements: readonly Element[]) =>
		elements.map((element) => ({ rule, steps: stepsTo(element) }));
	return [
		...found("sideways", widestIn(shown)),
		...found("cut-text", shown.filter(hidesItsText)),
		...found("half-outside", shown.filter(isHalfOutside)),
	];
}

/** What makes the page scroll sideways, by the first thing that reaches out of it. */
function widestIn(shown: readonly Element[]): Element[] {
	const { scrollWidth, clientWidth } = document.documentElement;
	if (scrollWidth <= clientWidth + 1) return [];
	const first = shown.find((each) => each.getBoundingClientRect().right > clientWidth + 1 && !scrollsInside(each));
	return [first ?? document.body];
}

/** Text of its own that its box cuts, by more than a stroke, without an ellipsis or a way to scroll. */
function hidesItsText(element: Element): boolean {
	const hasText = [...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.nodeValue?.trim());
	// A box of some pixels holds words for a screen reader alone.
	if (!hasText || element.clientWidth < 8 || element.clientHeight < 8) return false;
	const { overflowX, overflowY, textOverflow, webkitLineClamp, fontSize } = getComputedStyle(element);
	const cuts = (overflow: string) => overflow === "hidden" || overflow === "clip";
	const isWider = cuts(overflowX) && textOverflow === "clip" && element.scrollWidth > element.clientWidth + 2;
	const isHigher =
		cuts(overflowY) &&
		webkitLineClamp === "none" &&
		element.scrollHeight > element.clientHeight + Number.parseFloat(fontSize) / 2;
	return isWider || isHigher;
}

/** Something to press across the screen's edge. What is wholly outside, such as a closed menu, is so on purpose. */
function isHalfOutside(element: Element): boolean {
	if (!element.matches("a[href], button, input, select, textarea, summary, [role=button], [role=link]")) return false;
	const { left, right, width } = element.getBoundingClientRect();
	const edge = document.documentElement.clientWidth;
	const isAcross = (left < -1 && right > 1) || (left < edge - 1 && right > edge + 1);
	return width > 1 && isAcross && !scrollsInside(element);
}

/** Whether it lies in a part of the page that scrolls sideways by itself. */
function scrollsInside(element: Element): boolean {
	for (let at = element.parentElement; at !== null && at !== document.body; at = at.parentElement)
		if (/auto|scroll/.test(getComputedStyle(at).overflowX) && at.scrollWidth > at.clientWidth) return true;
	return false;
}

/** The way to `element`, its last four steps. In a form, `id` can be a field of that name: only the attribute is one. */
function stepsTo(element: Element): Step[] {
	const steps: Step[] = [];
	for (let at: Element | null = element; at !== null && steps.length < 4; at = at.parentElement)
		steps.unshift({
			element: at.localName.slice(0, 40),
			id: (at.getAttribute("id") ?? "").slice(0, 40),
			classes: (at.getAttribute("class") ?? "")
				.split(/\s+/)
				.filter(Boolean)
				.slice(0, 2)
				.map((name) => name.slice(0, 40)),
		});
	return steps;
}
