// The sets of skills of a factory, as the plugin's server code calls them (`SkillStore`). It checks no caller: the members
// over it do.

import { method, obj, queries } from "@earendil-works/pi-roam/v1";
import { FactoryId } from "./contract.ts";
import { factoryPlugin } from "./plugin.ts";
import { SKILL_ARGS, SkillSet } from "./skill-sync.ts";

const ONE = { factory: FactoryId };

export const SkillStore = factoryPlugin.local("skill-store", {
	version: 1,
	params: {},
	members: {
		/** The sets by name, the order in which they count. */
		sets: queries(SkillSet, { of: obj(ONE) }),
		add: method(obj({ ...ONE, ...SKILL_ARGS })),
		remove: method(obj({ ...ONE, ...SKILL_ARGS })),
		takeNewest: method(obj({ ...ONE, ...SKILL_ARGS })),
		/** Forgets what a factory set. Safe to repeat. */
		forget: method(obj(ONE)),
	},
});
