// The table of the pieces of work: each as the engine wrote it, with what the plugin keeps beside it. Its first
// version here is the one that 0.0.6 stored: whoever has an older one installs 0.0.6 first.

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
	str,
} from "@earendil-works/pi-roam/v1";
import { FactoryId, TicketId, type WorkState } from "./contract.ts";
import type { Item } from "./engine/shapes.ts";
import type { PictureId } from "./pictures.ts";
import { factoryPlugin } from "./plugin.ts";
import { noneOr, Texts } from "./stored-values.ts";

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
	told: noneOr(str()),
	forPerson: noneOr(str()),
	repairedHead: noneOr(str()),
	visible: Texts,
	isByOutsider: bool(),
	setupFails: noneOr(str()),
	sensitive: Texts,
	passedHead: noneOr(str()),
	found: arr(obj({ kind: str(), text: str() })),
	taught: Texts,
	rule: noneOr(str()),
	askedAt: noneOr(str()),
	outdated: bool(),
	redAtRepair: bool(),
	wishes: Texts,
	sentBack: noneOr(str<NonNullable<Item["sentBack"]>>()),
	cardStays: opt(bool()),
	whyAside: noneOr(str()),
	secondTries: int({ min: 0 }),
	asideAt: noneOr(str()),
	conflictAt: noneOr(str()),
	conflictRepairs: int({ min: 0 }),
	broughtUpFrom: noneOr(str()),
	alsoAsked: noneOr(arr(str())),
	unsent: noneOr(StoredUnsent),
	sent: noneOr(str()),
};

/** The engine's lists of work, a row per piece, with the sessions and the question we have for it. */
export const FirstItems = factoryPlugin.table("items", {
	version: 12,
	columns: {
		factory: FactoryId,
		name: str(),
		key: str(),
		repository: str(),
		item: json(obj(STORED_ITEM), { version: 11 }),
		since: EpochMs,
		/** `""`: none. */
		ticket: TicketId,
		building: SessionId,
		review: SessionId,
		request: str<RequestId>(),
		/** What its session waits for: a free place, or a person's answer in it. */
		waits: str<"" | "place" | "taken" | "off" | "busy" | "setup" | "skills" | "answer" | "hold">(),
		/** What its sessions cost, in US dollars. */
		cost: num({ default: 0 }),
		/** What a review saw of the pages; left out: nothing. */
		seen: opt(json(StoredSeen, { version: 1 })),
		/** How full the machine is that it waits for. */
		busy: str({ default: "" }),
		/** What a person said about its turn; `""`: nothing. */
		turn: str<"" | "first" | "hold">({ default: "" }),
	},
	key: ["factory", "name", "key"],
	indexes: { by_since: ["factory", "since", "name", "key"] },
});

// The steps. Of the column `item` only the newest version has a `migrate`: Chord gives it a cell of any version before, and
// never asks the versions between. That holds as long as no step goes over the rows (`rows`): such a step reads them as the
// version before it has them, which then needs a `migrate` of its own.

/** Version 13: its repairs in all, the newest of a person's words that one of them was handed, and what can end its lying aside. */
const THIRTEENTH_ITEM = {
	...STORED_ITEM,
	repairs: int(),
	newestWord: str(),
	lacksRepair: bool(),
	resumedAt: noneOr(str()),
};

export const ItemsWithAllRepairs = evolveTable(FirstItems, (t) =>
	t.json("item", json(obj(THIRTEENTH_ITEM), { version: 12 })),
);

/** Version 14: what its card says of the files that a person is always asked about. */
export const Items = evolveTable(ItemsWithAllRepairs, (t) =>
	t.json(
		"item",
		json(obj({ ...THIRTEENTH_ITEM, asks: Texts }), {
			version: 13,
			migrate: (old) => {
				// Also a line from before 0.0.6 that nobody wrote anew since.
				// biome-ignore lint/nursery/noUnsafeTypeAssertion: what any version before stored; the first has the least.
				const known = old as Omit<Item, keyof typeof SINCE_THE_FIRST | "isByOutsider"> & {
					readonly isByOutsider?: boolean;
				};
				const { checked, groundwork, ...item } = { ...SINCE_THE_FIRST, ...NOT_CHECKED, ...known };
				const going = WAS_CHECKED.has(item.state) ? ({ state: "found", tries: 0, note: "" } as const) : {};
				return { ...item, ...going, isByOutsider: known.isByOutsider ?? isFromGitHub(item) };
			},
		}),
	),
);

/** What 0.0.2 knew of a piece of work that it looked at before anyone built it, and the states of that. */
const NOT_CHECKED = { checked: null, groundwork: null };
export const WAS_CHECKED: ReadonlySet<string> = new Set(["checking", "asked-to-build"]);

/**
 * All that was added since version 1, for what an engine or a store from before says. Nobody knows what a repair from
 * before was given: it counts as a red check, so one that brought nothing is tried again.
 */
export const SINCE_THE_FIRST = {
	weakened: [],
	secret: null,
	leftovers: null,
	told: null,
	forPerson: null,
	repairedHead: null,
	visible: [],
	setupFails: null,
	sensitive: [],
	passedHead: null,
	found: [],
	taught: [],
	rule: null,
	askedAt: null,
	outdated: false,
	redAtRepair: true,
	wishes: [],
	sentBack: null,
	whyAside: null,
	secondTries: 0,
	asideAt: null,
	conflictAt: null,
	conflictRepairs: 0,
	broughtUpFrom: null,
	alsoAsked: null,
	unsent: null,
	sent: null,
	repairs: 0,
	newestWord: "",
	lacksRepair: false,
	resumedAt: null,
	asks: [],
};

/** Whether other people can have written it: a ticket and the default branch's repair are the factory's own. */
export function isFromGitHub({ kind }: Pick<Item, "kind">): boolean {
	return kind === "issue" || kind === "pull";
}

/** A piece of work's row. */
export type ItemLine = RowOf<ColumnsOf<typeof Items>>;
