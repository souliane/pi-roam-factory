// A place of the factory's own, made with one press: a workspace with its factory in it, fixed there, that opens with the
// Factory app. Its agents get the rules of the repository they work on and nothing of the person's (`fence.ts`). Data
// only.

import { editor } from "@earendil-works/pi-roam/v1";
import { FactorySummary, NewFactory } from "./contract.ts";
import { factoryPlugin } from "./plugin.ts";

/** The workspace kind. Its make asks what a factory's does. */
export const FactoryPlace = factoryPlugin.workspace("place", {
	leaf: false,
	make: { atLeast: editor, for: "people" },
	input: NewFactory,
	/** Its factory's (`facts.ts`). */
	summary: FactorySummary,
	// Only what its sessions need comes down from above, one by one (`fence/close.ts`).
	showsThings: false,
});
