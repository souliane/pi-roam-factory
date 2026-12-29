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
		waits: str<"" | "place" | "taken" | "off" | "busy" | "setup" | "skills" | "answer" | "hold">(),
	},
	key: ["factory", "name", "key"],
	indexes: { by_since: ["factory", "since", "name", "key"] },
});

// The steps. Of the column `item` only the newest version has a `migrate`: Chord gives it a cell of any version before, and
// never asks the versions between. That holds as long as no step goes over the rows (`rows`): such a step reads them as the
// version before it has them, which then needs a `migrate` of its own.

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
		.json("item", json(SecondStoredItem, { version: 2 }))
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
	t.json("item", json(FourthStoredItem, { version: 3 })),
);

/**
 * Version 5: whether somebody without write access wrote it. Of what came from GitHub before, nobody knows: it counts as
 * such a person's until it is looked at again.
 */
const FIFTH_ITEM = { ...FOURTH_ITEM, isByOutsider: bool() };

export const ItemsWithAuthor = evolveTable(ItemsWithVisible, (t) =>
	t.json("item", json(obj(FIFTH_ITEM), { version: 4 })),
);

/** What version 6 added to a piece of work, for one from before it. */
const NO_SETUP_FAILURE = { setupFails: null };

/** Version 6: why its setup fails, though it works on the branch it goes to. */
const SIXTH_ITEM = { ...FIFTH_ITEM, setupFails: noneOr(str()) };

export const ItemsWithSetup = evolveTable(ItemsWithAuthor, (t) =>
	t.json("item", json(obj(SIXTH_ITEM), { version: 5 })),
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
	t.json("item", json(obj(SEVENTH_ITEM), { version: 6 })),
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

export const ItemsWithRules = evolveTable(ItemsWithCheck, (t) =>
	t.add("turn", str<"" | "first" | "hold">({ default: "" })).json("item", json(obj(EIGHTH_ITEM), { version: 7 })),
);

/**
 * What version 9 added to a piece of work, for one from before it. Nobody knows what a repair from before was given: it
 * counts as a red check, so one that brought nothing is tried again.
 */
const NEW_IN_NINE = { redAtRepair: true };

/** Version 9: whether a check was red already when its last repair began. */
const NINTH_ITEM = { ...EIGHTH_ITEM, redAtRepair: bool() };

export const ItemsWithRepairs = evolveTable(ItemsWithRules, (t) =>
	t.json("item", json(obj(NINTH_ITEM), { version: 8 })),
);

/** What version 10 added to a piece of work, for one from before it. */
const NEW_IN_TEN = { wishes: [], sentBack: null };

/** Version 10: what people wrote about it on cards, whether one sent its pull request back, and if its card stayed. */
const TENTH_ITEM = {
	...NINTH_ITEM,
	wishes: Texts,
	sentBack: noneOr(str<NonNullable<Item["sentBack"]>>()),
	cardStays: opt(bool()),
};

export const ItemsWithWishes = evolveTable(ItemsWithRepairs, (t) =>
	t.json("item", json(obj(TENTH_ITEM), { version: 9 })),
);

/** What version 11 added to a piece of work, for one from before it. */
const NEW_IN_ELEVEN = {
	whyAside: null,
	secondTries: 0,
	asideAt: null,
	conflictAt: null,
	conflictRepairs: 0,
	broughtUpFrom: null,
	alsoAsked: null,
};

/** Version 11: why it stepped aside, how often it was tried again by itself, and the default branch as it was then. */
const ELEVENTH_ITEM = {
	...TENTH_ITEM,
	whyAside: noneOr(str()),
	secondTries: int({ min: 0 }),
	asideAt: noneOr(str()),
	conflictAt: noneOr(str()),
	conflictRepairs: int({ min: 0 }),
	broughtUpFrom: noneOr(str()),
	alsoAsked: noneOr(arr(str())),
};

export const ItemsWithSecondTries = evolveTable(ItemsWithWishes, (t) =>
	t.json(
		"item",
		json(obj(ELEVENTH_ITEM), {
			version: 10,
		}),
	),
);

/** What version 12 added to a piece of work, for one from before it. */
const NEW_IN_TWELVE = { unsent: null, sent: null };
const NEW_IN_THIRTEEN = { repairs: 0, newestWord: "", lacksRepair: false, resumedAt: null };

const StoredFound = obj({
	id: str(),
	text: str(),
	file: noneOr(str()),
	line: noneOr(int()),
	answer: noneOr(str()),
});

const StoredUnsent = obj({
	commit: noneOr(str()),
	before: noneOr(str()),
	base: str(),
	title: str(),
	text: str(),
	answers: arr(obj({ thread: noneOr(str()), text: str() })),
	found: arr(StoredFound),
	at: str(),
	asks: noneOr(str()),
	allowed: noneOr(str()),
	read: noneOr(str()),
});

/** Version 12: what was handed in and isn't on GitHub yet, and the newest commit that was read here before it was sent. */
const TWELFTH_ITEM = { ...ELEVENTH_ITEM, unsent: noneOr(StoredUnsent), sent: noneOr(str()) };

/** Version 13: its repairs in all, the newest of a person's words that one of them was handed, and what can end its lying aside. */
const THIRTEENTH_ITEM = {
	...TWELFTH_ITEM,
	repairs: int(),
	newestWord: str(),
	lacksRepair: bool(),
	resumedAt: noneOr(str()),
};

export const ItemsReadHere = evolveTable(ItemsWithSecondTries, (t) =>
	t.json("item", json(obj(TWELFTH_ITEM), { version: 11 })),
);

/** What version 14 added to a piece of work, for one from before it. */
const NEW_IN_FOURTEEN = { asks: [] };

/** Version 14: what its card says of the files that a person is always asked about. */
const FOURTEENTH_ITEM = { ...THIRTEENTH_ITEM, asks: Texts };

export const ItemsWithAllRepairs = evolveTable(ItemsReadHere, (t) =>
	t.json("item", json(obj(THIRTEENTH_ITEM), { version: 12 })),
);
export const Items = evolveTable(ItemsWithAllRepairs, (t) =>
	t.json(
		"item",
		json(obj(FOURTEENTH_ITEM), {
			version: 13,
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
	...NEW_IN_NINE,
	...NEW_IN_TEN,
	...NEW_IN_ELEVEN,
	...NEW_IN_TWELVE,
	...NEW_IN_THIRTEEN,
	...NEW_IN_FOURTEEN,
};

/** Whether other people can have written it: a ticket and the default branch's repair are the factory's own. */
export function isFromGitHub({ kind }: Pick<Item, "kind">): boolean {
	return kind === "issue" || kind === "pull";
}

/** A piece of work's row. */
export type ItemLine = RowOf<ColumnsOf<typeof Items>>;
