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
		/** The sets in their order. */
		sets: queries(SkillSet, { of: obj(ONE) }),
		add: method(obj({ ...ONE, ...SKILL_ARGS.added })),
		remove: method(obj({ ...ONE, ...SKILL_ARGS.one })),
		look: method(obj({ ...ONE, ...SKILL_ARGS.one })),
		takeNewer: method(obj({ ...ONE, ...SKILL_ARGS.newer })),
		order: method(obj({ ...ONE, ...SKILL_ARGS.order })),
		/** Forgets what a factory set. Safe to repeat. */
		forget: method(obj(ONE)),
	},
});
