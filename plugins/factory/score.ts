// The score card as the page gets it: a few figures of this month and the one before, and the newest merged work. A figure
// that couldn't be measured is `null`, never 0. Followed only while somebody looks at it, so it is an object of its own.

import {
	arr,
	EpochMs,
	int,
	nul,
	num,
	obj,
	Server,
	type Static,
	str,
	union,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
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

/** One merged piece of work: a pull request, with the issue or ticket it came from. */
export const Piece = obj({
	repository: str(),
	key: str(),
	number: union([int(), nul()]),
	title: str(),
	url: union([str(), nul()]),
	merged: EpochMs,
	/** What was counted on its way; `null`: it was under way before anybody counted. */
	way: union([
		obj({
			minutes: int(),
			/** How much of it a person was waited for. */
			waited: int(),
			tries: int(),
			rounds: int(),
			findings: int(),
			cards: int(),
		}),
		nul(),
	]),
	cost: union([num(), nul()]),
	/** The steps an agent took, each with its model; `model` `null`: the one its place had. */
	steps: arr(obj({ task: str(), model: union([str(), nul()]), effort: str() })),
});

/** One merged piece of work (see `Piece`). */
export type Piece = Static<typeof Piece>;

/** The score card: this month, the one before, and the newest merged work first. */
export const Score = obj({ now: Month, before: Month, pieces: arr(Piece) });

/** The score card (see `Score`). */
export type Score = Static<typeof Score>;

/** The score card of the factory `thing`, for whoever may see it from `workspace`. */
export const ScoreCard = factoryPlugin.remote("score-card", {
	version: 1,
	params: { workspace: WorkspaceId, thing: FactoryId },
	hostAddress: () => Server(),
	admission: obj({}),
	state: { score: Score },
});
