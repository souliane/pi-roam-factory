// The sets of skills as a factory's holders see them, and what holds for a session: where each skill fits is what a person
// said, else what is shipped.

import type { Caller, Ctx, PiRoamPrincipal, Reference } from "@earendil-works/pi-roam/v1";
import { forbidden } from "@earendil-works/pi-roam/v1";
import type { FactoryId } from "./contract.ts";
import type { FactoryStore } from "./own.server.ts";
import type { SkillStore } from "./skill-store.server.ts";
import type { SkillSet } from "./skill-sync.ts";
import type { SkillName } from "./steps.ts";

/** Where well-known skills fit, unless a person says otherwise. */
const SHIPPED_FITS: Readonly<Record<string, readonly string[]>> = {
	"ac-python": ["pyproject.toml"],
	"ac-django": ["manage.py"],
};

type Fits = { readonly skill: string; readonly files: readonly string[] };

/** The files where `skill` has to be read; none: it is only offered. */
function filesFor(skill: string, said: readonly Fits[]): readonly string[] {
	return said.find((each) => each.skill === skill)?.files ?? SHIPPED_FITS[skill] ?? [];
}

/** The sets, each skill with where it fits. */
export function setsWithFits(sets: readonly SkillSet[], said: readonly Fits[]): SkillSet[] {
	return sets.map((set) => ({
		...set,
		skills: set.skills.map((skill) => ({ ...skill, fits: [...filesFor(skill.name, said)] })),
	}));
}

/** What of the sets counts for a session: those that were taken, and every rule that names a file. */
export function wishesOf(sets: readonly SkillSet[], said: readonly Fits[]) {
	const names = [...new Set(sets.flatMap(({ skills }) => skills.map(({ name }) => name)))];
	return {
		sets: sets.flatMap(({ repository, commit }) => (commit === null ? [] : [{ repository, commit }])),
		fits: names.map((skill) => ({ skill, files: filesFor(skill, said) })).filter(({ files }) => files.length > 0),
	};
}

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
		changeSkillFits: (rule: { readonly skill: SkillName; readonly fits: string[] | null }, ctx: Own) =>
			changed(store.changeFits({ factory, ...rule }, ctx), ctx),
	};
}
