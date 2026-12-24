// The same kind of mistake again. A reviewer is shown what reviews of other pull requests here found, and says where it finds
// the same kind once more; then the repair adds one line to AGENTS.md. What was found is remembered with the work it was
// found in, so for as long as finished work is.

import { type Case, pullOf, verdictOf } from "./case.ts";
import type { Item, Mistake, State, Verdict } from "./shapes.ts";
import { type ChangedFile, linesOf } from "./weakened.ts";

/** How many earlier mistakes a reviewer is shown, and how much of each. */
const MOST = 30;
const LONGEST = 300;
/** The rest of a card needs its room, too. */
const LONGEST_RULE = 1500;

/** A mistake of another pull request. `id`: of its kind. */
export type Earlier = { readonly id: string; readonly pull: number | null; readonly text: string };

/** What the repair of a pull request is to teach: its own mistake, and those before it. */
export type Lesson = { readonly mistake: string; readonly before: readonly Omit<Earlier, "id">[] };

/** The newest first, one of each kind. */
export function earlierThan(item: Item, items: readonly Item[]): readonly Earlier[] {
	const kinds = new Map<string, Earlier>();
	for (const { id, ...earlier } of foundIn(others(item, items))) if (!kinds.has(id)) kinds.set(id, { id, ...earlier });
	return [...kinds.values()].slice(0, MOST);
}

function others({ key }: Item, items: readonly Item[]): readonly Item[] {
	const pulls = items.filter((other) => other.kind === "pull" && other.key !== key);
	return pulls.sort((a, b) => Date.parse(b.since) - Date.parse(a.since));
}

function foundIn(items: readonly Item[]): readonly Earlier[] {
	return items.flatMap(({ number, found }) => found.map(({ kind, text }) => ({ id: kind, pull: number, text })));
}

/** `isRefused`: its review could not be posted. */
export function learntAfter(
	to: State,
	isRefused: boolean,
	about: Case,
	items: readonly Item[],
): Pick<Item, "found" | "taught"> {
	const { item } = about;
	return {
		found: isRefused ? [] : foundAfter(about, items),
		taught: to === "fixing" ? [...lessonsOf(item, items).keys()] : item.taught,
	};
}

/** Only what stands on GitHub, and nothing of a stranger's change: agents of other work read it. */
function foundAfter(about: Case, items: readonly Item[]): Item["found"] {
	const { item } = about;
	const verdict = verdictOf(about);
	// What was found before it went out may be the very thing that isn't for the public.
	if (verdict === null || item.unsent !== null || !pullOf(about).trusted) return item.found;
	const known = new Set(earlierThan(item, items).map(({ id }) => id));
	const mine = new Set(item.found.map(({ kind }) => kind));
	return [...item.found, ...mistakesIn(verdict, item, known).filter(({ kind }) => !mine.has(kind))].slice(-MOST);
}

function mistakesIn({ findings, head }: Verdict, { number }: Item, known: ReadonlySet<string>): readonly Mistake[] {
	return findings.flatMap(({ text, blocking, isPrivate, isForPerson, again }, at) => {
		if (!blocking || isPrivate || isForPerson) return [];
		const kind = again !== null && known.has(again) ? again : `${number}-${head.slice(0, 7)}-${at + 1}`;
		return [{ kind, text: text.slice(0, LONGEST).toWellFormed() }];
	});
}

/** Whether a kind of mistake was found in `item` first. */
function isItsOwn(kind: string, { number }: Item): boolean {
	return kind.startsWith(`${number}-`);
}

/** The kinds that came again in this pull request, and that no other one has a line for yet. */
export function lessonsOf(item: Item, items: readonly Item[]): ReadonlyMap<string, Lesson> {
	const before = foundIn(others(item, items));
	// One that was given up brought its line nowhere. After a no nobody is asked again.
	const taught = new Set(others(item, items).flatMap((other) => (other.state === "closed" ? [] : other.taught)));
	const came = (kind: string) => !isItsOwn(kind, item) && before.some(({ id }) => id === kind);
	const again = item.found.filter(({ kind }) => came(kind) && !taught.has(kind));
	return new Map(
		again.map(({ kind, text }) => [
			kind,
			{ mistake: text, before: before.filter(({ id }) => id === kind).map(({ id: _kind, ...each }) => each) },
		]),
	);
}

/** The lines a change adds to the rules of the repository, for the card on which a person allows them; `null`: none. */
export function ruleIn(files: readonly ChangedFile[]): string | null {
	const added = files.filter(({ name }) => name === "AGENTS.md").flatMap(({ patch }) => linesOf(patch, "+"));
	const rule = added
		.map(({ text }) => text.trim())
		.filter(Boolean)
		.join(" ");
	if (rule === "") return null;
	const more = rule.length - LONGEST_RULE;
	if (more <= 0) return rule;
	// What a person doesn't see they haven't allowed.
	return `${rule.slice(0, LONGEST_RULE).toWellFormed()} […] ${more} more characters stand in AGENTS.md: read them there before you say yes.`;
}
