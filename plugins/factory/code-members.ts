// The repository with a factory's code as the factory's holders see it.

import {
	type Caller,
	type Ctx,
	forbidden,
	type PiRoamPrincipal,
	type Reference,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import type { CodeStore } from "./code-store.server.ts";
import type { FactoryId } from "./contract.ts";

type Own = Ctx<PiRoamPrincipal>;

export function codeMembers({
	factory,
	workspace,
	caller,
	store,
}: {
	readonly factory: FactoryId;
	readonly workspace: WorkspaceId;
	readonly caller: Caller;
	readonly store: Reference<typeof CodeStore>;
}) {
	return {
		followCode: async ({ repository }: { readonly repository: string | null }, ctx: Own) => {
			if (caller.kind !== "person") throw forbidden("souliane.factory: a person chooses what steers the agents");
			if (repository === null) return store.forget({ factory, everything: false }, ctx);
			return store.follow({ factory, workspace, person: caller.person, repository }, ctx);
		},
		lookAtCode: (ctx: Own) => store.look({ factory }, ctx),
		proposeCode: (ctx: Own) => store.propose({ factory }, ctx),
	};
}
