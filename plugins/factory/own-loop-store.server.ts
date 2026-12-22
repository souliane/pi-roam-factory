// The own loops' store as the plugin's server code calls it (`OwnLoopStore`). As with `FactoryStore`, it checks no
// caller: the members over it do (`own-loop-members.ts`).

import { bool, method, obj, opt, PersonId, queries, SessionId, str, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { Location } from "@earendil-works/pi-roam/v1/harness";
import { LocationOrNull, ModelChoiceOrNull } from "@earendil-works/pi-roam/v1/sessions";
import { FactoryId } from "./contract.ts";
import { HandedIn } from "./own-loop-tables.ts";
import { OwnLoop, OwnLoopId, When } from "./own-loops.ts";
import { factoryPlugin } from "./plugin.ts";

const ONE = { factory: FactoryId, loop: OwnLoopId };

/** The own loops with their runs, and the jobs that run them and clean up after them (`own-loop-store.ts`). */
export const OwnLoopStore = factoryPlugin.local("own-loop-store", {
	version: 1,
	params: {},
	members: {
		/** A factory's own loops, the oldest first. */
		loops: queries(OwnLoop, { of: obj({ factory: FactoryId }) }),
		add: method(
			obj({
				factory: FactoryId,
				workspace: WorkspaceId,
				person: PersonId,
				name: str(),
				when: When,
				instruction: str(),
				location: opt(Location),
				model: ModelChoiceOrNull,
				on: bool(),
			}),
			obj({ loop: OwnLoopId }),
		),
		/** `person`: whom it works for from now on. */
		change: method(
			obj({
				...ONE,
				person: PersonId,
				name: opt(str()),
				when: opt(When),
				instruction: opt(str()),
				location: opt(LocationOrNull),
				model: opt(ModelChoiceOrNull),
			}),
		),
		switch: method(obj({ ...ONE, on: bool() })),
		/** Switches every own loop of a factory off. */
		allOff: method(obj({ factory: FactoryId })),
		run: method(obj(ONE)),
		remove: method(obj(ONE)),
		/** Forgets a factory's own loops, and stops what runs. Safe to repeat. */
		forget: method(obj({ factory: FactoryId })),
		/** Notes where their factory is now. */
		placed: method(obj({ factory: FactoryId, workspace: WorkspaceId })),
		/** Whether an own loop started session `session`. */
		started: method(obj({ session: SessionId }), bool()),
		/** Keeps what session `session` hands in; `false`: its run is over. */
		handIn: method(obj({ session: SessionId, result: HandedIn }), bool()),
	},
});
