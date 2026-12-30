// What another plugin's server code may ask about loops and do to them, and what it may give a run of a loop.

import {
	arr,
	bool,
	type Ctx,
	type EpochMs,
	method,
	obj,
	PersonId,
	type PiRoamPrincipal,
	queries,
	SessionId,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { Loop, LoopId, NewLoop } from "./contract.ts";
import { loopsPlugin } from "./plugin.ts";

const AT = obj({ workspace: WorkspaceId });

/** The loops of every place. It checks no caller: who asks has checked what a person may do. */
export const LoopsAnywhere = loopsPlugin.local("anywhere", {
	version: 1,
	params: {},
	members: {
		/** The loops right in `workspace`. */
		of: queries(Loop, { of: AT }),
		/** Switches every loop right in `workspace` off, but those in `but`. What is at work goes on. */
		allOff: method(obj({ workspace: WorkspaceId, but: arr(LoopId) })),
		/** Whether a loop started session `session`. */
		started: method(obj({ session: SessionId }), bool()),
		/** Adds it to the first list in `workspace`, or a new one, unless its id is there. `false`: no model, so none. */
		add: method(obj({ workspace: WorkspaceId, person: PersonId, loop: LoopId, make: NewLoop }), bool()),
		/** Takes it away, in whatever list it is; one that is gone already is no fault. */
		remove: method(obj({ loop: LoopId })),
	},
});

/** What the plugin that made a loop gives each of its runs besides the instruction. */
export type LoopFeed = {
	/**
	 * Asked as a run of the loop's own begins. `undefined`: not this plugin's loop. `null`: nothing since `since`, when its
	 * last run ended (0: never), so there is no run. A text: the session is given it as material.
	 */
	readonly read: (
		asked: { readonly loop: LoopId; readonly workspace: WorkspaceId; readonly since: EpochMs },
		ctx: Ctx<PiRoamPrincipal>,
	) => Promise<string | null | undefined>;
};

export const LoopFeeds = loopsPlugin.registry<LoopFeed, readonly LoopFeed[]>("feeds", { version: 1 });
