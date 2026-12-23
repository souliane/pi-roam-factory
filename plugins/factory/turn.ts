// What a person says about the turn of a piece of work on the Board: before all other, or not now. Data only.

import { nul, oneOf, type Static, union } from "@earendil-works/pi-roam/v1";

/** `first`: it gets the next free agent; `hold`: nothing begins for it; `null`: nobody said anything. */
export const Turn = union([oneOf("first", "hold"), nul()]);

/** What a person said about the turn of a piece of work (see `Turn`). */
export type Turn = Static<typeof Turn>;
