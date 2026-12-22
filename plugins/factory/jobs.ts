// The store's persisted jobs: the long work outside transactions, each run again after a restart. What a job keeps is stored
// data: a changed shape is a new version that takes the old one (`accepts`), and `test/stored-shapes.test.ts` says so.

import {
	arr,
	bool,
	type JsonValue,
	lit,
	nul,
	obj,
	oneOf,
	PersonId,
	type RequestId,
	SessionId,
	type Static,
	str,
	union,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { FactoryId } from "./contract.ts";
import type { Task } from "./engine/shapes.ts";
import { EngineFailure, KeptCheck, KeptRepositories } from "./engine-kept.ts";
import { factoryPlugin } from "./plugin.ts";

const Place = { factory: FactoryId, name: str() };

/** What a tick was told, and what the engine answered: as JSON, since the engine's shapes grow (`tickAnswer` reads it). */
const Ticked = union([
	obj({ kind: lit("answered"), answer: str(), told: obj({ sessions: arr(str()), questions: arr(str()) }) }),
	EngineFailure,
]);

/** A tick's answer as version 1 kept it. */
type FirstTicked =
	| (Omit<Extract<Static<typeof Ticked>, { kind: "answered" }>, "answer"> & { readonly answer: JsonValue })
	| EngineFailure;

/** One loop's tick in one repository. */
export const Tick = factoryPlugin.job("tick", {
	version: 2,
	args: obj({ ...Place, loop: str<Task>(), byHand: bool() }),
	result: Ticked,
	accepts: {
		1: {
			args: (old: { factory: FactoryId; name: string; loop: Task; byHand: boolean }) => old,
			result: (old: FirstTicked) => (old.kind === "failed" ? old : { ...old, answer: JSON.stringify(old.answer) }),
		},
	},
	persist: { resume: "rerun" },
});

type At = { readonly factory: FactoryId; readonly name: string };
type FirstChecked = { kind: "answered"; answer: { warnings: { text: string; url: string | null }[] } } | EngineFailure;
type SecondChecked =
	| {
			kind: "answered";
			answer: {
				warnings: { text: string; url: string | null }[];
				machine?: { text: string; details: string[] } | null;
			};
	  }
	| EngineFailure;

/** One check of a repository's setup. */
export const Check = factoryPlugin.job("check", {
	version: 3,
	args: obj(Place),
	result: union([obj({ kind: lit("answered"), answer: KeptCheck }), EngineFailure]),
	accepts: {
		// Version 1 said what it found of the machine among the other warnings.
		1: { args: (old: At) => old, result: (old: FirstChecked) => old },
		// Version 2 didn't say whether the repository is public.
		2: { args: (old: At) => old, result: (old: SecondChecked) => old },
	},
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

/** Takes a session whose work is done out of the lists; `done` false: its work began again. */
export const Archive = factoryPlugin.job("archive", {
	version: 1,
	args: obj({ session: SessionId }),
	result: obj({ done: bool() }),
	persist: { resume: "rerun" },
});

/** Deletes a session whose work is done for good; `done` as for `Archive`. */
export const Remove = factoryPlugin.job("remove", {
	version: 1,
	args: obj({ session: SessionId, person: PersonId, workspace: WorkspaceId, machine: str<MachineId>() }),
	result: obj({ done: bool() }),
	persist: { resume: "rerun" },
});
