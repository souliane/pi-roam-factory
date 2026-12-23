// What a reader of a list of loops may do, as the pages hand it down (`undefined`: not theirs, so no control shows).

import type { Context } from "@earendil-works/pi-roam/v1";
import type { Access, Owned } from "@earendil-works/pi-roam/v1/web";
import type { LoopsKind, NewLoop } from "./contract.ts";

/** Switching a loop and running it now. */
export type MaySwitch = Access<typeof LoopsKind.contract, "switch">;

/** Changing and deleting loops. */
export type MayConfigure = Access<typeof LoopsKind.contract, "configure">;

/** Adding a loop to a list, or to a place that has no list yet. */
export type Adder = {
	/** The held object the adding belongs to. */
	readonly owner: Owned;
	readonly add: (loop: NewLoop, ctx: Context) => Promise<unknown>;
};

/** Adding to a list that is there. */
export function adderOf(may: MayConfigure | undefined): Adder | undefined {
	if (may === undefined) return undefined;
	return { owner: may, add: (loop, ctx) => may.addLoop(loop, ctx) };
}
