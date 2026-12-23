// The table of the score card: what happened to each piece of work on its way. An item's row holds only the present and
// goes after a month; this one is kept long enough to compare two months.

import {
	bool,
	type ColumnsOf,
	EpochMs,
	evolveTable,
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

/**
 * The counts of one piece of work: an issue, a ticket or a pull request, each its own. The page shows no `waited`,
 * `cards`, `tries`, `findings` and `models`: they are kept for the factory's look back at its own work, since nobody can
 * count them afterwards; gone with 0.0.5 if nothing reads them by then.
 */
const FIRST_COUNT = {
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
};
const FirstCount = obj(FIRST_COUNT);

const { reviews: _reviews, ...COUNT } = FIRST_COUNT;
export const Count = obj(COUNT);

/** The counts of one piece of work (see `Count`). */
export type Count = Static<typeof Count>;

const FirstScores = factoryPlugin.table("scores", {
	version: 1,
	columns: { factory: FactoryId, name: str(), key: str(), count: json(FirstCount, { version: 1 }) },
	key: ["factory", "name", "key"],
});

/** Version 2: the number of reviews, which nothing read, is no longer counted. */
export const Scores = evolveTable(FirstScores, (t) =>
	t.json(
		"count",
		json(Count, {
			version: 2,
			migrate: (old) => {
				// biome-ignore lint/nursery/noUnsafeTypeAssertion: what the version before stored
				const { reviews, ...count } = old as Static<typeof FirstCount>;
				return count;
			},
		}),
	),
);

/** A piece of work's counts, as stored. */
export type ScoreLine = RowOf<ColumnsOf<typeof Scores>>;
