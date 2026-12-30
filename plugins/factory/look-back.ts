// What went wrong in a factory's own work, counted from the steps of each piece of work, as the list that its loop "Look
// back" is given. Pure: the rows and the clock are given.

import { CARDS } from "./engine/flow.ts";
import { BRANCH_PREFIX, TICKET_BRANCH_PREFIX } from "./engine/things.ts";
import { DAY, HOUR, MINUTE } from "./engine/time.ts";
import type { ItemLine } from "./item-tables.ts";
import type { RepositoryLine, TakenStepLine } from "./tables.ts";

const PUSHED: ReadonlySet<string> = new Set(["the head moved", "someone trusted moved the head"]);

type Kept = {
	readonly repositories: readonly RepositoryLine[];
	readonly items: readonly ItemLine[];
	readonly steps: readonly TakenStepLine[];
};

/** One thing that went wrong: the step that showed it, and why in words that are the same each time. */
type Case = { readonly piece: ItemLine; readonly step: TakenStepLine; readonly why: string };

/** The list; `since`: when the loop's last run ended. `null`: nothing went wrong since then. */
export function lookBackList({ repositories, items, steps }: Kept, since: number, now: number): string | null {
	const hidden = repositories.filter((each) => each.public === false);
	// Beside a private repository, nothing stands where everybody reads.
	const shown = hidden.length > 0 ? hidden : repositories;
	const names = new Set(shown.map(({ name }) => name));
	const lately = steps
		.filter(({ from, to, at }) => from !== to && at > now - 30 * DAY)
		.toSorted((a, b) => a.at - b.at || a.order - b.order);
	const moves = Map.groupBy(lately, ({ name, key }) => `${name}\n${key}`);
	const cases = items
		// Of what somebody without write access wrote, nothing is listed.
		.filter(({ name, item }) => names.has(name) && !item.isByOutsider)
		.flatMap((piece) => casesOf(piece, moves.get(`${piece.name}\n${piece.key}`) ?? []));
	const listed = [...Map.groupBy(cases, ({ piece, why }) => `${piece.name}\n${why}`).values()]
		.filter((those) => those.some(({ step }) => step.at > since))
		.sort((a, b) => b.length - a.length)
		.slice(0, 20);
	if (listed.length === 0) return null;
	const list = shown.flatMap(({ name, repository, public: isPublic }) => {
		const reasons = listed.filter(([first]) => first?.piece.name === name).map(reasonOf);
		return reasons.length === 0 ? [] : [{ repository, is: isPublic === false ? "private" : "public", reasons }];
	});
	return JSON.stringify(list, null, 1).slice(0, 30_000).toWellFormed();
}

function reasonOf(cases: readonly Case[]) {
	const { piece, step, why } = cases.reduce((a, b) => (b.step.at > a.step.at ? b : a));
	// A ticket is private: of a piece that came from one, the list has no words.
	const isTicket = piece.ticket !== "" || piece.item.branch?.startsWith(TICKET_BRANCH_PREFIX) === true;
	return {
		why,
		times: cases.length,
		first: new Date(Math.min(...cases.map((each) => each.step.at))).toISOString().slice(0, 10),
		pieces: [...new Set(cases.map(({ piece: { key } }) => key.slice(key.indexOf("#"))))].slice(0, 10),
		lastNote: isTicket ? undefined : cut(step.note),
		lastWords: isTicket || step.words === "" ? undefined : cut(step.words),
	};
}

function cut(text: string): string {
	return text.slice(0, 200).toWellFormed();
}

function casesOf(piece: ItemLine, moves: readonly TakenStepLine[]): readonly Case[] {
	const isOurs = piece.item.branch?.startsWith(BRANCH_PREFIX) === true;
	// One piece alone shows how often it was sent back.
	const back = moves.filter(isSentBack);
	return [
		...(back.length < 3 ? [] : back.map((step) => ({ piece, step, why: "Sent back three times or more" }))),
		...moves.flatMap((step, place) => whysOf(step, moves[place - 1], isOurs).map((why) => ({ piece, step, why }))),
	];
}

/** Whether this move says something new against the work. */
function isSentBack({ from, to, when }: TakenStepLine, place: number, moves: readonly TakenStepLine[]): boolean {
	// Not a repair that brought nothing, also where its commit is made first, nor another try at what had stood.
	if (to !== "findings" || ["fixing", "aside", "stuck"].includes(from) || when === "its commit is made") return false;
	// Nor what is found once more with no agent at work since: after a card about an update, or GitHub's update of it.
	const left = moves.slice(0, place).findLast((each) => each.from === "findings");
	return from !== "found" || (left?.to !== "asked" && left?.only !== "git hub brought it up");
}

/** What one move shows: something done by hand from outside, a card for nothing, or work put aside. */
function whysOf(move: TakenStepLine, before: TakenStepLine | undefined, isOurs: boolean): readonly string[] {
	const { at, from, to, when, only, by, note } = move;
	const after = before === undefined ? 0 : at - before.at;
	const why = only === "" ? when : `${when}, ${only}`;
	return [
		from === "closed" && before?.when === "closed or taken back" && after <= HOUR && "Gone and back within an hour",
		// A repair moves the head itself.
		(when === "somebody pushed meanwhile" || (PUSHED.has(only) && from !== "fixing" && isOurs)) &&
			"Somebody pushed to its branch",
		when === "a person says yes" &&
			(from === "stuck" || from === "aside") &&
			to !== "closed" &&
			to !== "ready" &&
			"“Try again” by hand",
		// A card is shown after twenty minutes: one that was over by then, nobody saw.
		CARDS[from] !== undefined &&
			by !== "person" &&
			after > 20 * MINUTE &&
			!note.startsWith("On hold") &&
			`A card for nothing: ${why}`,
		to === "aside" && `Put aside: ${why}`,
	].filter((found) => found !== false);
}
