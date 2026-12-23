// The contract of the status line: how much room Pi's machine has and what is left of the AI allowance, as one thing in Pi
// that comes down to every place. Data only.

import {
	arr,
	bool,
	EpochMs,
	type IdOf,
	int,
	nul,
	num,
	obj,
	oneOf,
	type Static,
	str,
	union,
	viewer,
} from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { statusPlugin } from "./plugin.ts";

// The plugin's message catalog, for translations (`translations`).
export { messages } from "./messages.ts";

const Share = num({ min: 0, max: 1 });

/** The room of the machine Pi runs on. A figure is `null` where the machine doesn't tell it. */
export const Room = obj({
	/** When the figures were read; `null`: they never were. */
	at: union([EpochMs, nul()]),
	/** Whether the newest look failed: the figures are older ones. */
	away: bool(),
	/** The load of the last minute, over all processors. */
	load: union([num({ min: 0 }), nul()]),
	processors: union([int({ min: 1 }), nul()]),
	/** The share in use. */
	memory: union([Share, nul()]),
	disk: union([Share, nul()]),
});

/** The room of a machine (see `Room`). */
export type Room = Static<typeof Room>;

/** What is left for one sign-in at an AI provider. */
export const Login = obj({
	name: str(),
	/** The share left in the window that is fullest; `null`: not known, its window has begun anew since it was seen. */
	left: union([Share, nul()]),
	/** When that window begins anew. */
	backAt: union([EpochMs, nul()]),
	/** When the provider last said so. */
	seenAt: EpochMs,
});

/** What is left for one sign-in (see `Login`). */
export type Login = Static<typeof Login>;

/** Why the allowance isn't known: the file can't be read, or it isn't in the described form. */
const AllowanceProblem = oneOf("away", "form");

/** Why the allowance isn't known (see `AllowanceProblem`). */
export type AllowanceProblem = Static<typeof AllowanceProblem>;

/** The allowance as the file tells it. */
export const Allowance = obj({
	/** When it was written there; `null`: it couldn't be read. */
	at: union([EpochMs, nul()]),
	problem: union([AllowanceProblem, nul()]),
	logins: arr(Login),
});

/** The allowance (see `Allowance`). */
export type Allowance = Static<typeof Allowance>;

/** The status line: one in every Pi, there from the start. */
export const StatusKind = statusPlugin.thing("line", {
	version: 2,
	state: {
		/** `null`: not looked at yet. */
		room: union([Room, nul()]),
		/** `null`: nothing tells it, or it wasn't looked at yet. */
		allowance: union([Allowance, nul()]),
	},
	ticks: {
		read: {
			label: messages.message("tickRead"),
			for: "people",
			gives: ["room", "allowance"],
			atLeast: viewer,
		},
	},
	seed: { name: "Status line", input: {} },
});

/** The status line's id. */
export type StatusId = IdOf<typeof StatusKind>;
