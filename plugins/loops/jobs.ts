// The plugin's persisted jobs. What they keep is stored data: a change needs a new version.

import {
	arr,
	bool,
	nul,
	obj,
	oneOf,
	PersonId,
	SessionId,
	type Static,
	str,
	union,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { type LoopId, LoopsId } from "./contract.ts";
import { loopsPlugin } from "./plugin.ts";
import { Offer, Told } from "./tables.ts";

const EndedAs = oneOf("finished", "failed", "stopped");

/** One run: its session, then its document. */
export const Run = loopsPlugin.job("run", {
	version: 1,
	args: obj({ run: str() }),
	result: obj({ ended: EndedAs, problem: str() }),
	persist: { resume: "rerun" },
});

/**
 * One card, from its raising to its answer. It keeps by itself what an answer needs: the card may stand longer than the row
 * of its run.
 */
const CardArgs = obj({
	run: str(),
	list: LoopsId,
	loop: str<LoopId>(),
	person: PersonId,
	workspace: WorkspaceId,
	/** `""`: none was made. */
	session: SessionId,
	machine: str<MachineId>(),
	/** The loop's name. */
	name: str(),
	told: Told,
	/** `null`: it takes no answer. */
	offer: union([Offer, nul()]),
});
export type CardArgs = Static<typeof CardArgs>;

/** Raises a card and waits for its answer (see `CardArgs`); `isThere`: whether its session stood in the lists then. */
export const Card = loopsPlugin.job("card", {
	version: 1,
	args: CardArgs,
	result: obj({ suggestion: str(), words: str(), by: str(), isThere: bool() }),
	persist: { resume: "rerun" },
});

/** Cleans up after one list's older runs; `failed`: the loops of which something is left, with why. */
export const Tidy = loopsPlugin.job("tidy", {
	version: 1,
	args: obj({ list: LoopsId }),
	result: obj({ failed: arr(obj({ loop: str<LoopId>(), text: str() })) }),
	persist: { resume: "rerun" },
});
