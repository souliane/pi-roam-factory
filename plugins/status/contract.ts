// The contract of the status line: how much room Pi's machine has and what is left of the AI allowance, as one thing in Pi
// that comes down to every place. Data only.

import {
	admin,
	arr,
	bool,
	EpochMs,
	type IdOf,
	int,
	method,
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
import { PLACE_PATTERN } from "./place-name.ts";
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

/** Why the allowance isn't known: the place can't be reached, nothing is there, or it isn't in the described form. */
const AllowanceProblem = oneOf("away", "missing", "form");

/** Why the allowance isn't known (see `AllowanceProblem`). */
export type AllowanceProblem = Static<typeof AllowanceProblem>;

/** The allowance as the place named in the settings tells it. */
export const Allowance = obj({
	/** When it was written there; `null`: it couldn't be read. */
	at: union([EpochMs, nul()]),
	problem: union([AllowanceProblem, nul()]),
	logins: arr(Login),
});

/** The allowance (see `Allowance`). */
export type Allowance = Static<typeof Allowance>;

/** Where the allowance is told: a web address or a file on Pi's machine; empty: nowhere. */
const AllowanceFrom = str({ max: 1000, pattern: PLACE_PATTERN });

/** The status line: one in every Pi, there from the start. */
export const StatusKind = statusPlugin.thing("line", {
	version: 1,
	state: {
		/** `null`: not looked at yet. */
		room: union([Room, nul()]),
		/** `null`: the settings name no place that tells it, or it wasn't looked at yet. */
		allowance: union([Allowance, nul()]),
		allowanceFrom: AllowanceFrom,
	},
	methods: { readAllowanceFrom: method(obj({ from: AllowanceFrom })) },
	ticks: {
		read: {
			label: messages.message("tickRead"),
			for: "people",
			gives: ["room", "allowance"],
			atLeast: viewer,
		},
		/** It names a file on Pi's own machine, or an address that is asked from there and may have a key in it. */
		configure: {
			label: messages.message("tickConfigure"),
			for: "people",
			gives: ["read", "allowanceFrom", "readAllowanceFrom"],
			atLeast: admin,
		},
	},
	seed: { name: "Status line", input: {} },
});

/** The status line's id. */
export type StatusId = IdOf<typeof StatusKind>;

/** The status line's id. */
export const StatusId = str<StatusId>();
