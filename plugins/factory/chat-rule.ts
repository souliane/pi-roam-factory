// Whether a session hands its work over to a factory: a chat in the project of one that wants it. The server alone knows
// where a session is and who started it, so the session's worker asks it at each turn (`hand-over-worker.ts`).

import {
	bool,
	method,
	obj,
	oneOf,
	opt,
	PersonId,
	Server,
	SessionId,
	type Static,
	str,
	TypedPath,
} from "@earendil-works/pi-roam/v1";
import { FactoryId, LoopId, MergeRule } from "./contract.ts";
import { factoryPlugin } from "./plugin.ts";
import { RepositoryName } from "./repository-name.ts";

/** `chat`: it hands its work over; `free`: a factory started it, or it is in no such project. */
export const Standing = oneOf("chat", "free");

/** What a session is (see `Standing`). */
export type Standing = Static<typeof Standing>;

/** What a chat may ask of a factory, one at a time: how it merges, one more repository, a loop off or on, another place. */
export const WANTED = {
	merge: opt(MergeRule),
	repository: opt(RepositoryName),
	loop: opt(LoopId),
	on: opt(bool()),
	/** By the name Pi shows. */
	machine: opt(str({ min: 1, max: 200 })),
	folder: opt(TypedPath),
};
export const Wanted = obj(WANTED);
export type Wanted = Static<typeof Wanted>;

/** For the worker of `session` only. */
export const ChatRule = factoryPlugin.remote("chat-rule", {
	version: 1,
	params: { session: SessionId },
	hostAddress: () => Server(),
	admission: obj({}),
	state: {},
	methods: {
		standing: method(obj({}), Standing),
		/** `person`: who wrote there last. No `factory`: the only one whose settings they may change. */
		askFor: method(obj({ person: PersonId, factory: opt(FactoryId), wanted: Wanted }), obj({ text: str() })),
	},
});
