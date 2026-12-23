// The score card as the page gets it: a few figures of this month and the one before. A figure
// that couldn't be measured is `null`, never 0. Followed only while somebody looks at it, so it is an object of its own.

import { int, nul, num, obj, Server, type Static, str, union, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { FactoryId } from "./contract.ts";
import { factoryPlugin } from "./plugin.ts";

/** `hits` of `of`. */
const Share = obj({ hits: int(), of: int() });

/** So many of so many (see `Share`). */
export type Share = Static<typeof Share>;

/** One month's figures. */
export const Month = obj({
	/** `2026-12` */
	month: str(),
	merged: int(),
	/** From start to merge, the middle one of `timed` pieces, in minutes. */
	minutes: union([int(), nul()]),
	timed: int(),
	/** Those whose first review passed. */
	firstPassed: Share,
	/** The rounds of review whose repair changed nothing. */
	idleRounds: Share,
	/** Merged work that had to be taken up again within two weeks, as far as it can be seen by now. */
	cameBack: Share,
	/** Of one piece, on average over `priced` ones, in US dollars. */
	cost: union([num(), nul()]),
	priced: int(),
});

/** One month's figures (see `Month`). */
export type Month = Static<typeof Month>;

/** The score card: this month and the one before. */
export const Score = obj({ now: Month, before: Month });

/** The score card (see `Score`). */
export type Score = Static<typeof Score>;

/** The score card of the factory `thing`, for whoever may see it from `workspace`. */
export const ScoreCard = factoryPlugin.remote("score-card", {
	version: 2,
	params: { workspace: WorkspaceId, thing: FactoryId },
	hostAddress: () => Server(),
	admission: obj({}),
	state: { score: Score },
});
