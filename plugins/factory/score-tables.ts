// The table of the score card: what happened to each piece of work on its way. An item's row holds only the present and
// goes after a month; this one is kept long enough to compare two months.

import {
	bool,
	type ColumnsOf,
	EpochMs,
	int,
	json,
	map,
	nul,
	num,
	obj,
	type RowOf,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { FactoryId } from "./contract.ts";
import type { Item } from "./engine/shapes.ts";
import { factoryPlugin } from "./plugin.ts";

/** The counts of one piece of work: an issue, a ticket or a pull request, each its own. */
export const Count = obj({
	repository: str(),
	kind: str<Item["kind"]>(),
	number: union([int(), nul()]),
	title: str(),
	url: union([str(), nul()]),
	branch: union([str(), nul()]),
	began: EpochMs,
	/** Whether it was counted from its beginning: work that was under way before is known only in part. */
	whole: bool(),
	ending: str<"" | "merged" | "closed" | "declined">(),
	ended: union([EpochMs, nul()]),
	/** When merged work was taken up again; `null`: never. */
	cameBack: union([EpochMs, nul()]),
	/** Since when it waits for a person; `null`: it doesn't. */
	waitingSince: union([EpochMs, nul()]),
	/** How long it waited for a person before that, in milliseconds. */
	waited: int(),
	cards: int(),
	tries: int(),
	rounds: int(),
	/** The rounds whose repair left the commit as it was: the finding was answered, not followed. */
	idleRounds: int(),
	reviews: int(),
	findings: int(),
	/** What the first review said; `null`: none yet. */
	firstPassed: union([bool(), nul()]),
	/** In US dollars; 0: not known. */
	cost: num(),
	/** By task, the model of its newest session; `null`: the one its place had. */
	models: map(union([obj({ model: str(), effort: str<ModelChoice["thinking"]>() }), nul()])),
});

/** The counts of one piece of work (see `Count`). */
export type Count = Static<typeof Count>;

export const Scores = factoryPlugin.table("scores", {
	version: 1,
	columns: { factory: FactoryId, name: str(), key: str(), count: json(Count, { version: 1 }) },
	key: ["factory", "name", "key"],
});

/** A piece of work's counts, as stored. */
export type ScoreLine = RowOf<ColumnsOf<typeof Scores>>;
