// What another plugin's server code may ask about loops, and the one thing it may do to them.

import { bool, method, obj, queries, SessionId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { Loop } from "./contract.ts";
import { loopsPlugin } from "./plugin.ts";

const AT = obj({ workspace: WorkspaceId });

/** The loops of every place. It checks no caller: who asks has checked what a person may do. */
export const LoopsAnywhere = loopsPlugin.local("anywhere", {
	version: 1,
	params: {},
	members: {
		/** The loops right in `workspace`. */
		of: queries(Loop, { of: AT }),
		/** Switches every loop right in `workspace` off. What is at work goes on. */
		allOff: method(AT),
		/** Whether a loop started session `session`. */
		started: method(obj({ session: SessionId }), bool()),
	},
});
