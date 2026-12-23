// The sets of skills as a factory's holders see and change them.

import type { Caller, Ctx, PiRoamPrincipal, Reference } from "@earendil-works/pi-roam/v1";
import { forbidden } from "@earendil-works/pi-roam/v1";
import type { FactoryId } from "./contract.ts";
import type { FactoryStore } from "./own.server.ts";
import type { SkillStore } from "./skill-store.server.ts";

type Own = Ctx<PiRoamPrincipal>;
type One = { readonly repository: string };

export function skillMembers({
	factory,
	caller,
	store,
	factories,
}: {
	readonly factory: FactoryId;
	readonly caller: Caller;
	readonly store: Reference<typeof SkillStore>;
	readonly factories: Reference<typeof FactoryStore>;
}) {
	/** Changes the sets, and has what waits for a skill look again. */
	const changed = async (change: Promise<null>, ctx: Own) => {
		await change;
		return factories.skillsChanged({ factory }, ctx);
	};
	return {
		addSkillSet: async (one: One & { readonly commit?: string }, ctx: Own) => {
			if (caller.kind !== "person") throw forbidden("souliane.factory: a person chooses what steers the agents");
			return changed(store.add({ factory, ...one }, ctx), ctx);
		},
		removeSkillSet: (one: One, ctx: Own) => changed(store.remove({ factory, ...one }, ctx), ctx),
		lookAtSkillSet: (one: One, ctx: Own) => store.look({ factory, ...one }, ctx),
		takeNewerSkills: async (newer: One & { readonly commit: string }, ctx: Own) => {
			if (caller.kind !== "person") throw forbidden("souliane.factory: a person chooses what steers the agents");
			return changed(store.takeNewer({ factory, ...newer }, ctx), ctx);
		},
		orderSkillSets: (order: { readonly repositories: string[] }, ctx: Own) =>
			changed(store.order({ factory, ...order }, ctx), ctx),
	};
}
