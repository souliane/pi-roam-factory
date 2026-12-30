// The sets of skills as a factory's holders see and change them.

import type { Caller, Ctx, PiRoamPrincipal, Reference } from "@earendil-works/pi-roam/v1";
import { forbidden } from "@earendil-works/pi-roam/v1";
import type { FactoryId } from "./contract.ts";
import type { SkillStore } from "./skill-store.server.ts";

type Own = Ctx<PiRoamPrincipal>;
type One = { readonly repository: string };

export function skillMembers({
	factory,
	caller,
	store,
}: {
	readonly factory: FactoryId;
	readonly caller: Caller;
	readonly store: Reference<typeof SkillStore>;
}) {
	const mustBeAPerson = () => {
		if (caller.kind !== "person") throw forbidden("souliane.factory: a person chooses what steers the agents");
	};
	return {
		addSkillSet: async (one: One, ctx: Own) => {
			mustBeAPerson();
			return store.add({ factory, ...one }, ctx);
		},
		removeSkillSet: (one: One, ctx: Own) => store.remove({ factory, ...one }, ctx),
		takeNewestSkills: async (one: One, ctx: Own) => {
			mustBeAPerson();
			return store.takeNewest({ factory, ...one }, ctx);
		},
	};
}
