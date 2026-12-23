// The copies a factory keeps of its settings, as the plugin's server code calls them (`CopyStore`). It checks no caller:
// the members over it do.

import { method, nul, obj, queries, union, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { FactoryId } from "./contract.ts";
import { FromBefore, SettingsCopy } from "./copy-sync.ts";
import { factoryPlugin } from "./plugin.ts";

const Copies = obj({ copy: SettingsCopy, before: union([FromBefore, nul()]) });

const ONE = { factory: FactoryId };

export const CopyStore = factoryPlugin.local("copy-store", {
	version: 1,
	params: {},
	members: {
		/** The copy a factory keeps, and what it found from before. */
		copy: queries(Copies, { of: obj(ONE) }),
		/** Keeps a copy for this factory from now on, and notes where it is. */
		placed: method(obj({ ...ONE, workspace: WorkspaceId })),
		leaveBefore: method(obj(ONE)),
		/** Keeps none any more; what is written stays. Safe to repeat. */
		forget: method(obj(ONE)),
	},
});
