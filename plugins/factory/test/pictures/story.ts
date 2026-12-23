// The invented story the pictures tell: a web shop's factory gets the ticket "Show prices with tax" for three
// repositories; it reviews one, repairs another, and asks about the third with pictures of the basket before and after.

import type { Static } from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import type { FactoryId, TicketId, WorkItem, WorkState } from "../../contract.ts";
import { pull, work } from "../../engine/flow.generated.ts";
import { figuresOf } from "../../figures.ts";
import type { PictureId, Seen } from "../../pictures.ts";
import type { FactoryQuestion } from "../../question.ts";
import { SHIPPED_MINUTES } from "../../shipped.ts";
import type { TakenStep } from "../../step-history.ts";
import { stepsOf } from "../../step-members.ts";
import { unset } from "../../step-store.ts";
import type { StepSettings } from "../../steps.ts";
import { mergeCard, noteFor } from "../engine-words.ts";
import type { EveryValue } from "../members.ts";
import { ago, item, REVIEW, SESSION, SETTINGS } from "../sample.ts";
import { shop } from "../shop.ts";

/** Before the ticket is written, and when its first part asks for the merge. */
export type Scene = "start" | "asking";

export const TICKET = {
	title: "Show prices with tax",
	text: "Every price a customer sees includes the tax of their country, with a small line that says so.",
	repositories: ["acme/shop", "acme/search", "acme/emails"],
} as const;

/** What the reviewer saw of the basket, on a phone and on a desktop. */
export const SEEN = ([390, 1280] as const).map(
	(width): Seen => ({
		page: "/basket",
		what: "The sum includes the tax, and says so.",
		width,
		before: `before-${width}` as PictureId,
		after: `after-${width}` as PictureId,
	}),
);

/** The card about the shop's pull request, in the engine's own words. */
export function question(factory: FactoryId): Static<typeof FactoryQuestion.input> {
	const [shop] = parts();
	const { card, text, choices, links } = mergeCard(shop!);
	return { card, repository: shop!.repository, text, choices: [...choices], links: [...links], factory, seen: SEEN };
}

type State = Partial<WorkItem> & { readonly state: WorkState };

const ID = "t48" as TicketId;

/** Where each repository's part of the ticket is when the first one asks. */
const PARTS: readonly (State & { readonly number: number })[] = [
	{ number: 48, state: "asked-to-merge", since: ago(6), building: SESSION, review: REVIEW, seen: SEEN },
	{ number: 21, state: "reviewing", since: ago(2), building: SESSION, review: REVIEW },
	{ number: 17, state: "fixing", since: ago(3), building: SESSION, review: REVIEW },
];

function parts(): readonly WorkItem[] {
	return PARTS.map(({ state, number, ...part }, index) => {
		const repository = TICKET.repositories[index]!;
		return item(number, state, {
			ticket: ID,
			title: TICKET.title,
			repository,
			url: `https://github.com/${repository}/pull/${number}`,
			...part,
		});
	});
}

/** What the engine says of a pull request whose checks still run. */
function checksRun(): string {
	const about = { kind: "pull", number: 22, title: "", url: null, repository: "acme/search" } as const;
	return noteFor(about, "found", { checks: "running" });
}

/** What was on the Board before the ticket came. */
const OTHERS = [
	item(49, "reviewing", {
		title: "Remember the delivery address at checkout",
		building: SESSION,
		review: REVIEW,
		since: ago(2),
	}),
	item(22, "found", {
		repository: "acme/search",
		url: "https://github.com/acme/search/pull/22",
		title: "Find words with a typo",
		building: SESSION,
		since: ago(4),
		note: checksRun(),
	}),
	item(44, "merged", {
		title: "Sort orders by date",
		building: SESSION,
		cost: 1.84,
		since: ago(180),
	}),
	item(12, "merged", {
		repository: "acme/emails",
		url: "https://github.com/acme/emails/pull/12",
		title: "Send the receipt as text too",
		since: ago(300),
	}),
];

/** The steps of the line whose review found something, by the engine's own rows. */
const HISTORY: readonly TakenStep[] = [
	went(work, { from: "found", to: "building" }, "factory", 46),
	went(pull, { from: "found", to: "reviewing" }, "factory", 17),
	went(pull, { from: "reviewing", to: "findings", only: "the review found something" }, "agent", 9),
	went(pull, { from: "findings", to: "fixing" }, "factory", 3),
];

type Way = { readonly from: WorkState; readonly to: WorkState; readonly only?: string };

/** The step by the first row that goes this way; `only`: which of them, where more than one does. */
function went(table: typeof pull, { from, to, only }: Way, by: TakenStep["by"], minutes: number): TakenStep {
	const row = table.find(
		(each) => each.from.includes(from) && each.to === to && (only === undefined || each.only === only),
	);
	if (row === undefined) throw new Error(`the engine has no such way from ${from} to ${to}`);
	return { at: ago(minutes), order: 0, from, to, when: row.when, only: row.only, by, note: "", session: null };
}

/** More time for building. */
const STEPS: readonly StepSettings[] = [{ ...unset("code"), minutes: 480 }];

/** What the Pi of the pictures has: the machine of the clones, and the model chosen. */
type Place = { readonly machine: string; readonly model: ModelChoice | null };

/** Every state member of the kind in `scene`, and the history of the line looked at. */
export function told(scene: Scene, request: Parameters<typeof shop>[0], place: Place) {
	const mine = scene === "start" ? [] : parts();
	const rows = [...mine.map((part) => (part.seen.length > 0 ? { ...part, request } : part)), ...OTHERS];
	const { repositories, ...rest } = shop(request);
	const ticket = { ...rest.tickets.rows[0]!, ...TICKET, repositories: [...TICKET.repositories], ticket: ID };
	return {
		kind: {
			...rest,
			// As often as shipped, so that nothing in the settings is marked as changed.
			settings: {
				...rest.settings,
				agents: 3,
				model: place.model,
				location: { ...rest.settings.location, machine: place.machine },
			},
			loops: rest.loops.map((loop) => ({ ...loop, everyMinutes: SHIPPED_MINUTES })),
			repositories: repositories.map((each) => ({ ...each, warnings: [] })),
			tickets: { rows: scene === "start" ? [] : [ticket], moreAfter: false },
			board: { rows: rows.sort((a, b) => b.since - a.since), moreAfter: false },
			figures: figuresOf(rows, []),
			steps: stepsOf(STEPS, { ...SETTINGS, model: place.model }),
			code: null,
			copy: { writtenAt: null, failure: null },
			before: null,
			skillSets: [],
			skillFits: [],
		} satisfies EveryValue,
		history: HISTORY,
	};
}
