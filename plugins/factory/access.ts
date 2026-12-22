// What a reader of a factory may do, as the pages hand it down (`undefined`: not theirs, so no control shows).

import type { Access } from "@earendil-works/pi-roam/v1/web";
import type { FactoryKind } from "./contract.ts";

/** Writing a ticket. */
export type MayWrite = Access<typeof FactoryKind.contract, "write">;

/** Switching loops and presets, running a loop now, checking a repository, ending a ticket. */
export type MaySwitch = Access<typeof FactoryKind.contract, "switch">;

/** Changing the settings and the list of repositories, and answering questions. */
export type MayConfigure = Access<typeof FactoryKind.contract, "configure">;
