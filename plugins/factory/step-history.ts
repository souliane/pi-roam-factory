// The history of a piece of work: every step it took, when, why and by whom. Followed only while somebody looks at it, so
// it is an object of its own and no part of a line on the Board.

import {
	arr,
	EpochMs,
	int,
	nul,
	obj,
	oneOf,
	Server,
	SessionId,
	type Static,
	str,
	union,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { FactoryId, RepositoryName, WorkState } from "./contract.ts";
import { factoryPlugin } from "./plugin.ts";

/** One step a piece of work took; `when` and `only` are the words of its row in the engine's table (`engine/flow.ts`). */
export const TakenStep = obj({
	at: EpochMs,
	/** Its place among the steps of one look at GitHub. */
	order: int({ min: 0 }),
	from: WorkState,
	to: WorkState,
	when: str(),
	/** The condition of the row; empty: it always holds. */
	only: str(),
	by: oneOf("person", "agent", "GitHub", "factory"),
	/** What the work waited for then, as the Board said it. */
	note: str(),
	/** What a person wrote on the card; empty: nothing. */
	words: str(),
	/** What a review found that GitHub didn't get, each with its place. */
	found: arr(str()),
	/** The agent's session, when it was one's; gone after some days. */
	session: union([SessionId, nul()]),
});

/** One step (see `TakenStep`). */
export type TakenStep = Static<typeof TakenStep>;

/** The skills one agent was given. */
export const GivenTo = obj({
	run: str(),
	task: oneOf("code", "review", "second", "ship"),
	at: EpochMs,
	/** In the order it was told them: those it had to read, then those only offered. */
	skills: arr(obj({ name: str(), set: str(), commit: str(), why: oneOf("always", "fits", "needed", "offered") })),
});

/** The skills of one agent (see `GivenTo`). */
export type GivenTo = Static<typeof GivenTo>;

/** The steps of the piece of work `key`, the oldest first, for whoever may see the factory `thing` from `workspace`. */
export const StepHistory = factoryPlugin.remote("step-history", {
	version: 2,
	params: { workspace: WorkspaceId, thing: FactoryId, repository: RepositoryName, key: str({ min: 1, max: 300 }) },
	hostAddress: () => Server(),
	admission: obj({}),
	state: { steps: arr(TakenStep), given: arr(GivenTo) },
});
