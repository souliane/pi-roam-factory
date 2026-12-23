// What is set for each step, as the plugin's server code calls it (`StepStore`). It checks no caller: the members over it
// do (`step-members.ts`).

import { method, obj, queries } from "@earendil-works/pi-roam/v1";
import { FactoryId } from "./contract.ts";
import { factoryPlugin } from "./plugin.ts";
import { StepChange, StepSettings } from "./steps.ts";

export const StepStore = factoryPlugin.local("step-store", {
	version: 1,
	params: {},
	members: {
		/** The steps for which something is set. The default's model and tries are the settings' own (`FactoryStore`). */
		set: queries(StepSettings, { of: obj({ factory: FactoryId }) }),
		change: method(obj({ factory: FactoryId, change: StepChange })),
		/** Forgets what a factory set. Safe to repeat. */
		forget: method(obj({ factory: FactoryId })),
	},
});
