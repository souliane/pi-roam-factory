// The sets of skills of a factory, as the plugin's server code calls them (`SkillStore`). It checks no caller: the members
// over it do.

import { arr, method, obj, queries, str } from "@earendil-works/pi-roam/v1";
import { FactoryId } from "./contract.ts";
import { factoryPlugin } from "./plugin.ts";
import { SKILL_ARGS, SkillSet } from "./skill-sync.ts";
import { SkillName } from "./steps.ts";

const ONE = { factory: FactoryId };

const Fits = obj({ skill: SkillName, files: arr(str()) });

export const SkillStore = factoryPlugin.local("skill-store", {
	version: 1,
	params: {},
	members: {
		/** The sets in their order; where each skill fits is in `fits`. */
		sets: queries(SkillSet, { of: obj(ONE) }),
		/** Where a person said a skill fits; the others fit where it is shipped (`skill-members.ts`). */
		fits: queries(Fits, { of: obj(ONE) }),
		add: method(obj({ ...ONE, ...SKILL_ARGS.added })),
		remove: method(obj({ ...ONE, ...SKILL_ARGS.one })),
		look: method(obj({ ...ONE, ...SKILL_ARGS.one })),
		takeNewer: method(obj({ ...ONE, ...SKILL_ARGS.newer })),
		order: method(obj({ ...ONE, ...SKILL_ARGS.order })),
		changeFits: method(obj({ ...ONE, ...SKILL_ARGS.fits })),
		/** Forgets what a factory set. Safe to repeat. */
		forget: method(obj(ONE)),
	},
});
