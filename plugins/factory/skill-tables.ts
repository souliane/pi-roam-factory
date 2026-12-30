// What is kept of the sets of skills: each at the commit a person took. Stored shapes: a change is a new version of the
// table, and each version before stays here as it was.

import {
	arr,
	bool,
	type ColumnsOf,
	evolveTable,
	int,
	json,
	nul,
	obj,
	type RowOf,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { FactoryId } from "./contract.ts";
import { factoryPlugin } from "./plugin.ts";

const Strings = arr(str());

const FirstStoredSkill = {
	name: str(),
	description: str(),
	requires: Strings,
	path: str(),
	/** What git calls its folder with all that is in it. */
	tree: str(),
	problem: union([str(), nul()]),
};
const StoredSkill = obj({
	...FirstStoredSkill,
	/** `null`: stored by 0.0.2, which didn't read them. */
	paths: union([Strings, nul()]),
});
type StoredSkill = Static<typeof StoredSkill>;

/** The sets of a factory. */
export const FirstSkillSets = factoryPlugin.table("skill-sets", {
	version: 1,
	columns: {
		factory: FactoryId,
		/** `owner/name` in lower case. */
		name: str(),
		repository: str(),
		/** Its place in the order in which they count. */
		place: int(),
		/** `""`: none was taken yet. */
		commit: str(),
		skills: json(arr(obj(FirstStoredSkill)), { version: 1 }),
		/** The newest one that was looked at; `""`: it is the same. */
		newer: str(),
		newerSkills: json(arr(obj(FirstStoredSkill)), { version: 1 }),
		/** The look under way, or the last one; one that isn't it counts no more. */
		look: str(),
		looking: bool(),
		/** Why the last look failed; `""`: it didn't. */
		failure: str(),
	},
	key: ["factory", "name"],
	indexes: { by_place: ["factory", "place", "name"] },
});

const Skills = json(arr(StoredSkill), {
	version: 2,
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: what version 1 stored
	migrate: (old) => (old as Omit<StoredSkill, "paths">[]).map((skill) => ({ ...skill, paths: null })),
});

/** Version 2: the files that call for a skill. */
export const SkillSetsWithPaths = evolveTable(FirstSkillSets, (t) =>
	t.json("skills", Skills).json("newerSkills", Skills),
);

/** Version 3: Pi reads the skills itself, so a set is its repository and its commit. */
export const SkillSets = evolveTable(SkillSetsWithPaths, (t) =>
	t.drop("place").drop("skills").drop("newer").drop("newerSkills").drop("look").drop("looking").drop("failure"),
);

/** A set's row. */
export type SkillSetLine = RowOf<ColumnsOf<typeof SkillSets>>;
