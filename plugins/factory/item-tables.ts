// The table of the pieces of work: each as the engine wrote it, with what the plugin keeps beside it, and every shape it had.

import {
	arr,
	bool,
	type ColumnsOf,
	EpochMs,
	evolveTable,
	int,
	json,
	num,
	obj,
	opt,
	type RequestId,
	type RowOf,
	SessionId,
	type Static,
	str,
} from "@earendil-works/pi-roam/v1";
import { FactoryId, TicketId, type WorkState } from "./contract.ts";
import type { Item } from "./engine/shapes.ts";
import type { PictureId } from "./pictures.ts";
import { factoryPlugin } from "./plugin.ts";
import { noneOr, Texts } from "./stored-values.ts";

/** A piece of work as the engine wrote it, stored without bounds. */
const STORED_ITEM = {
	key: str(),
	kind: str<Item["kind"]>(),
	number: noneOr(int()),
	title: str(),
	url: noneOr(str()),
	state: str<WorkState>(),
	head: noneOr(str()),
	branch: noneOr(str()),
	tries: int(),
	rounds: int(),
	shown: noneOr(str()),
	weakened: Texts,
	secret: noneOr(str()),
	leftovers: noneOr(str()),
	since: str(),
	note: str(),
};

const FirstStoredItem = obj(STORED_ITEM);
const SecondStoredItem = obj({ ...STORED_ITEM, told: noneOr(str()) });

/** The engine's lists of work, a row per piece, with the sessions and the question we have for it. */
export const FirstItems = factoryPlugin.table("items", {
	version: 1,
	columns: {
		factory: FactoryId,
		name: str(),
		key: str(),
		repository: str(),
		item: json(FirstStoredItem, { version: 1 }),
		since: EpochMs,
		/** `""`: none. */
		ticket: TicketId,
		building: SessionId,
		review: SessionId,
		request: str<RequestId>(),
		/** What its session waits for: a free place, or a person's answer in it. */
		waits: str<"" | "place" | "off" | "busy" | "setup" | "skills" | "answer" | "hold">(),
	},
	key: ["factory", "name", "key"],
	indexes: { by_since: ["factory", "since", "name", "key"] },
});

/** Version 2: what its sessions cost, in US dollars. */
export const ItemsWithCost = evolveTable(FirstItems, (t) => t.add("cost", num({ default: 0 })));

/** What a change looks like, as `Seen` in `pictures.ts`, stored without bounds. */
export const StoredSeen = arr(
	obj({
		page: str(),
		what: str(),
		width: int(),
		before: noneOr(str<PictureId>()),
		after: str<PictureId>(),
	}),
);

/**
 * Version 3: what a passed review told the owner only, and what it saw of the pages (`seen`, left out: nothing),
 * and how full the machine is it waits for (`busy`).
 */
export const ItemsWithSeen = evolveTable(ItemsWithCost, (t) =>
	t
		.json(
			"item",
			json(SecondStoredItem, {
				version: 2,
				// biome-ignore lint/nursery/noUnsafeTypeAssertion: what the version before stored.
				migrate: (old) => ({ ...(old as Static<typeof FirstStoredItem>), told: null }),
			}),
		)
		.add("seen", opt(json(StoredSeen, { version: 1 })))
		.add("busy", str({ default: "" })),
);

/** What version 4 added to a piece of work, for one from before it. */
const NEW_IN_ITEMS = { forPerson: null, repairedHead: null, visible: [] };

/** Version 4: what people see of a change, and what a review left to a person. */
const FOURTH_ITEM = {
	...STORED_ITEM,
	told: noneOr(str()),
	forPerson: noneOr(str()),
	repairedHead: noneOr(str()),
	visible: Texts,
};
const FourthStoredItem = obj(FOURTH_ITEM);

export const ItemsWithVisible = evolveTable(ItemsWithSeen, (t) =>
	t.json(
		"item",
		json(FourthStoredItem, {
			version: 3,
			// biome-ignore lint/nursery/noUnsafeTypeAssertion: what the version before stored.
			migrate: (old) => ({ told: null, ...(old as Static<typeof FirstStoredItem>), ...NEW_IN_ITEMS }),
		}),
	),
);

/**
 * Version 5: whether somebody without write access wrote it. Of what came from GitHub before, nobody knows: it counts as
 * such a person's until it is looked at again.
 */
const FIFTH_ITEM = { ...FOURTH_ITEM, isByOutsider: bool() };

export const ItemsWithAuthor = evolveTable(ItemsWithVisible, (t) =>
	t.json(
		"item",
		json(obj(FIFTH_ITEM), {
			version: 4,
			migrate: (old) => {
				// biome-ignore lint/nursery/noUnsafeTypeAssertion: what any version before stored; the first has the least.
				const item = { told: null, ...NEW_IN_ITEMS, ...(old as Static<typeof FirstStoredItem>) };
				return { ...item, isByOutsider: isFromGitHub(item) };
			},
		}),
	),
);

/** What version 6 added to a piece of work, for one from before it. */
const NO_SETUP_FAILURE = { setupFails: null };

/** Version 6: why its setup fails, though it works on the branch it goes to. */
const SIXTH_ITEM = { ...FIFTH_ITEM, setupFails: noneOr(str()) };

export const ItemsWithSetup = evolveTable(ItemsWithAuthor, (t) =>
	t.json(
		"item",
		json(obj(SIXTH_ITEM), {
			version: 5,
			migrate: (old) => {
				// biome-ignore lint/nursery/noUnsafeTypeAssertion: what any version before stored; the first has the least.
				const known = old as Static<typeof FirstStoredItem> & { readonly isByOutsider?: boolean };
				const item = { told: null, ...NEW_IN_ITEMS, ...NO_SETUP_FAILURE, ...known };
				return { ...item, isByOutsider: known.isByOutsider ?? isFromGitHub(item) };
			},
		}),
	),
);

/** What version 7 added to a piece of work, for one from before it. */
const NOT_CHECKED = { checked: null, groundwork: null };

const StoredGroundwork = obj({
	verdict: str(),
	why: str(),
	instead: noneOr(str()),
	context: arr(obj({ from: str(), what: str(), url: noneOr(str()) })),
	couldNotRead: Texts,
	decision: noneOr(str()),
});

/** Version 7: what its check found before anyone builds it, and of which text. */
const SEVENTH_ITEM = { ...SIXTH_ITEM, checked: noneOr(str()), groundwork: noneOr(StoredGroundwork) };

export const ItemsWithCheck = evolveTable(ItemsWithSetup, (t) =>
	t.json(
		"item",
		json(obj(SEVENTH_ITEM), {
			version: 6,
			migrate: (old) => {
				// biome-ignore lint/nursery/noUnsafeTypeAssertion: what any version before stored; the first has the least.
				const known = old as Static<typeof FirstStoredItem> & { readonly isByOutsider?: boolean };
				const item = { told: null, ...NEW_IN_ITEMS, ...NO_SETUP_FAILURE, ...NOT_CHECKED, ...known };
				return { ...item, isByOutsider: known.isByOutsider ?? isFromGitHub(item) };
			},
		}),
	),
);

/** What version 8 added to a piece of work, for one from before it. */
const NEW_IN_EIGHT = {
	sensitive: [],
	passedHead: null,
	found: [],
	taught: [],
	rule: null,
	askedAt: null,
	outdated: false,
};

/**
 * Version 8: what a person said about its turn (`""`: nothing); the marked files of its change, and the commit that passed
 * its first review; what its reviews found, and the rule it brings when that came again; when somebody was asked about a
 * stranger's text, and whether that changed under the open card. No wish is checked before it is built any more: one that
 * was, or whose card was open, waits to be built.
 */
const EIGHTH_ITEM = {
	...SIXTH_ITEM,
	sensitive: Texts,
	passedHead: noneOr(str()),
	found: arr(obj({ kind: str(), text: str() })),
	taught: Texts,
	rule: noneOr(str()),
	askedAt: noneOr(str()),
	outdated: bool(),
};

export const Items = evolveTable(ItemsWithCheck, (t) =>
	t.add("turn", str<"" | "first" | "hold">({ default: "" })).json(
		"item",
		json(obj(EIGHTH_ITEM), {
			version: 7,
			migrate: (old) => {
				// biome-ignore lint/nursery/noUnsafeTypeAssertion: what any version before stored; the first has the least.
				const known = old as Static<typeof FirstStoredItem> & { readonly isByOutsider?: boolean };
				const { checked, groundwork, ...item } = { ...SINCE_THE_FIRST, ...NOT_CHECKED, ...known };
				const going = WAS_CHECKED.has(item.state) ? ({ state: "found", tries: 0, note: "" } as const) : {};
				return { ...item, ...going, isByOutsider: known.isByOutsider ?? isFromGitHub(item) };
			},
		}),
	),
);

/** The states of a check, which 0.0.2 had. */
export const WAS_CHECKED: ReadonlySet<string> = new Set(["checking", "asked-to-build"]);

/** All that was added since version 1, for what an engine or a store from before says. */
export const SINCE_THE_FIRST = {
	weakened: [],
	secret: null,
	leftovers: null,
	told: null,
	...NEW_IN_ITEMS,
	...NO_SETUP_FAILURE,
	...NEW_IN_EIGHT,
};

/** Whether other people can have written it: a ticket and the default branch's repair are the factory's own. */
export function isFromGitHub({ kind }: Pick<Item, "kind">): boolean {
	return kind === "issue" || kind === "pull";
}

/** A piece of work's row. */
export type ItemLine = RowOf<ColumnsOf<typeof Items>>;
