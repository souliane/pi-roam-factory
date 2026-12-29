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

/** The counts of one piece of work, an issue, a ticket or a pull request, each its own, as version 1 had them. */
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
	waitingSince: union([EpochMs, nul()]),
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
	models: map(union([obj({ model: str(), effort: str<ModelChoice["thinking"]>() }), nul()])),
};
const FirstCount = obj(FIRST_COUNT);

const { reviews: _reviews, ...SECOND_COUNT } = FIRST_COUNT;
const {
	waitingSince: _waitingSince,
	waited: _waited,
	cards: _cards,
	tries: _tries,
	findings: _findings,
	models: _models,
	...COUNT
} = SECOND_COUNT;
export const Count = obj(COUNT);

/** The counts of one piece of work (see `Count`). */
export type Count = Static<typeof Count>;

const FirstScores = factoryPlugin.table("scores", {
	version: 1,
	columns: { factory: FactoryId, name: str(), key: str(), count: json(FirstCount, { version: 1 }) },
	key: ["factory", "name", "key"],
});

/** Version 2: the number of reviews, which nothing read, is no longer counted. */
const SecondScores = evolveTable(FirstScores, (t) => t.json("count", json(obj(SECOND_COUNT), { version: 2 })));

/** Version 3: nor is what else nothing read. It is given what any version before stored. */
export const Scores = evolveTable(SecondScores, (t) =>
	t.json(
		"count",
		json(Count, {
			version: 3,
			migrate: (old) => {
				// biome-ignore lint/nursery/noUnsafeTypeAssertion: what a version before stored
				const { reviews, waitingSince, waited, cards, tries, findings, models, ...count } = old as Static<
					typeof FirstCount
				>;
				return count;
			},
		}),
	),
);

/** A piece of work's counts, as stored. */
export type ScoreLine = RowOf<ColumnsOf<typeof Scores>>;
