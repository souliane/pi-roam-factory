// The store as the plugin's own server code calls it (`LoopStore`). It checks no caller: the kinds over it are held by
// those the things layer let in, and check what a caller may do beyond that (`loops-server.ts`).

import {
	arr,
	bool,
	method,
	obj,
	opt,
	PersonId,
	queries,
	SessionId,
	str,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { Location } from "@earendil-works/pi-roam/v1/harness";
import { LocationOrNull, ModelChoiceOrNull } from "@earendil-works/pi-roam/v1/sessions";
import { Loop, LoopId, LoopsId, When } from "./contract.ts";
import { loopsPlugin } from "./plugin.ts";
import { LookAtGitHub, OnGitHub } from "./result.ts";
import { HandedIn, Offer } from "./tables.ts";

const ONE = { list: LoopsId, loop: LoopId };

/** The lists with their loops and runs, and the jobs that run them and clean up after them (`store.ts`). */
export const LoopStore = loopsPlugin.local("store", {
	version: 1,
	params: {},
	members: {
		/** A list's loops, the oldest first. */
		loops: queries(Loop, { of: obj({ list: LoopsId }) }),
		/** The loops of every list right in `workspace`. */
		here: queries(Loop, { of: obj({ workspace: WorkspaceId }) }),
		/** Keeps a new list, in the commit that makes it. */
		make: method(obj({ list: LoopsId, workspace: WorkspaceId })),
		add: method(
			obj({
				list: LoopsId,
				/** Its id; left out: a new one. One that a list has already stays as it is. */
				loop: opt(LoopId),
				workspace: WorkspaceId,
				person: PersonId,
				name: str(),
				when: When,
				instruction: str(),
				location: opt(Location),
				model: ModelChoiceOrNull,
				on: bool(),
			}),
			obj({ loop: LoopId }),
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
		/** Switches every loop of the lists in `workspace` off, but those in `but`. */
		allOff: method(obj({ workspace: WorkspaceId, but: arr(LoopId) })),
		run: method(obj(ONE)),
		/** `list` left out: from whichever list has it. */
		remove: method(obj({ list: opt(LoopsId), loop: LoopId })),
		/** Forgets a list and its loops, and stops what runs. Safe to repeat. */
		forget: method(obj({ list: LoopsId })),
		/** Notes where a list is now. */
		placed: method(obj({ list: LoopsId, workspace: WorkspaceId })),
		/** Whether a loop in `workspace` that was given no model has one to think with. */
		hasModel: method(obj({ workspace: WorkspaceId }), bool()),
		/** Issues and pull requests for session `session`, without the words of strangers. */
		lookAtGitHub: method(obj({ session: SessionId, asked: LookAtGitHub }), OnGitHub),
		/** Whether a loop started session `session`. */
		started: method(obj({ session: SessionId }), bool()),
		/** Keeps what session `session` hands in; `false`: its run is over. */
		handIn: method(obj({ session: SessionId, result: HandedIn, offer: Offer, asks: bool() }), bool()),
	},
});
