// The store of the repository with a factory's code, as the plugin's server code calls it (`CodeStore`). It checks no
// caller: the members over it do (`code-members.ts`).

import { bool, map, method, nul, obj, PersonId, queries, str, union, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodeSource } from "./code-sync.ts";
import { FactoryId, RepositoryName } from "./contract.ts";
import { factoryPlugin } from "./plugin.ts";

const ONE = { factory: FactoryId };

export const CodeStore = factoryPlugin.local("code-store", {
	version: 1,
	params: {},
	members: {
		source: queries(CodeSource, { of: obj(ONE) }),
		/** Follows a repository from now on, as `person`, whose rights decide what may be changed; looks at it at once. */
		follow: method(obj({ ...ONE, repository: RepositoryName, person: PersonId, workspace: WorkspaceId })),
		/** Follows none any more; `everything`: the factory goes, with all that is kept. Safe to repeat. */
		forget: method(obj({ ...ONE, everything: bool() })),
		look: method(obj(ONE)),
		propose: method(obj(ONE)),
		/** Notes where the factory is now. */
		placed: method(obj({ ...ONE, workspace: WorkspaceId })),
		/** Tells which texts the plugin ships now, by loop: who has their own is asked about a new one. */
		shippedNow: method(obj({ ...ONE, texts: map(str()) })),
		/** The repository with the factory's code; `null`: there is none. */
		repositoryOf: method(obj(ONE), union([str(), nul()])),
	},
});
