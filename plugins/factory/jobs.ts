// The store's persisted jobs: the long work outside transactions, each run again after a restart. What a job keeps is stored
// data: a changed shape is a new version that takes the old one (`accepts`), and `test/stored-shapes.test.ts` says so.

import {
	arr,
	bool,
	lit,
	nul,
	obj,
	oneOf,
	PersonId,
	type RequestId,
	SessionId,
	str,
	union,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { FactoryId } from "./contract.ts";
import type { Loop } from "./engine/shapes.ts";
import { EngineFailure, KeptCheck, KeptRepositories } from "./engine-kept.ts";
import { factoryPlugin } from "./plugin.ts";

const Place = { factory: FactoryId, name: str() };

/** What a tick was told, and what the engine answered: as JSON, since the engine's shapes grow (`tickAnswer` reads it). */
const Ticked = union([
	obj({ kind: lit("answered"), answer: str(), told: obj({ sessions: arr(str()), questions: arr(str()) }) }),
	EngineFailure,
]);

/** One loop's tick in one repository. */
export const Tick = factoryPlugin.job("tick", {
	version: 2,
	args: obj({ ...Place, loop: str<Loop>(), byHand: bool() }),
	result: Ticked,
	persist: { resume: "rerun" },
});

/** One check of a repository's setup. */
export const Check = factoryPlugin.job("check", {
	version: 2,
	args: obj(Place),
	result: union([obj({ kind: lit("answered"), answer: KeptCheck }), EngineFailure]),
	persist: { resume: "rerun" },
});

/** One read of the repositories there are. */
export const Find = factoryPlugin.job("find", {
	version: 1,
	args: obj({ factory: FactoryId }),
	result: union([obj({ kind: lit("answered"), answer: KeptRepositories }), EngineFailure]),
	persist: { resume: "rerun" },
});

/** One session, from its start to its end. */
export const Work = factoryPlugin.job("work", {
	version: 1,
	args: obj({ run: str() }),
	result: obj({ ended: oneOf("finished", "failed", "stopped"), problem: str() }),
	persist: { resume: "rerun" },
});

/** Tells a session something, once. */
export const Hear = factoryPlugin.job("hear", {
	version: 1,
	args: obj({ id: str(), session: SessionId, text: str() }),
	result: obj({}),
	persist: { resume: "rerun" },
});

/** Has another agent answer one question of an agent at work. */
export const Advise = factoryPlugin.job("advise", {
	version: 1,
	args: obj({ id: str() }),
	result: obj({}),
	persist: { resume: "rerun" },
});

/** Deletes the pictures of a piece of work that left the Board. */
export const ForgetPictures = factoryPlugin.job("forget-pictures", {
	version: 1,
	args: obj({ ...Place, key: str() }),
	result: obj({}),
	persist: { resume: "rerun" },
});

/** One question, from its card to its answer; `null`: nobody answered; `""`: it is no longer asked. */
export const Question = factoryPlugin.job("question", {
	version: 1,
	args: obj({ question: str() }),
	result: obj({ answer: union([str(), nul()]) }),
	persist: { resume: "rerun" },
});

/** Takes one card back, as the person who asked it. */
export const Withdraw = factoryPlugin.job("withdraw", {
	version: 1,
	args: obj({ request: str<RequestId>(), person: PersonId }),
	result: obj({}),
	persist: { resume: "rerun" },
});

/** Takes a session whose agent is done out of the lists; `done` false: it was put to work again. */
export const Archive = factoryPlugin.job("archive", {
	version: 1,
	args: obj({ session: SessionId }),
	result: obj({ done: bool() }),
	persist: { resume: "rerun" },
});

/** Deletes a session whose work is done for good; `done` false: its work began again. */
export const Remove = factoryPlugin.job("remove", {
	version: 1,
	args: obj({ session: SessionId, person: PersonId, workspace: WorkspaceId, machine: str<MachineId>() }),
	result: obj({ done: bool() }),
	persist: { resume: "rerun" },
});
