// What is kept of the sets of skills: each at the commit a person took. Stored shapes: a change is a new version of the
// table. The first one here is the one that 0.0.6 stored.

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
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { FactoryId } from "./contract.ts";
import { factoryPlugin } from "./plugin.ts";

const Strings = arr(str());

const StoredSkill = obj({
	name: str(),
	description: str(),
	requires: Strings,
	path: str(),
	/** What git calls its folder with all that is in it. */
	tree: str(),
	problem: union([str(), nul()]),
	/** The files that call for it. */
	paths: union([Strings, nul()]),
});

/** The sets of a factory. */
export const FirstSkillSets = factoryPlugin.table("skill-sets", {
	version: 2,
	columns: {
		factory: FactoryId,
		/** `owner/name` in lower case. */
		name: str(),
		repository: str(),
		/** Its place in the order in which they count. */
		place: int(),
		/** `""`: none was taken yet. */
		commit: str(),
		skills: json(arr(StoredSkill), { version: 2 }),
		/** The newest one that was looked at; `""`: it is the same. */
		newer: str(),
		newerSkills: json(arr(StoredSkill), { version: 2 }),
		/** The look under way, or the last one; one that isn't it counts no more. */
		look: str(),
		looking: bool(),
		/** Why the last look failed; `""`: it didn't. */
		failure: str(),
	},
	key: ["factory", "name"],
	indexes: { by_place: ["factory", "place", "name"] },
});

/** Version 3: Pi reads the skills itself, so a set is its repository and its commit. */
export const SkillSets = evolveTable(FirstSkillSets, (t) =>
	t.drop("place").drop("skills").drop("newer").drop("newerSkills").drop("look").drop("looking").drop("failure"),
);

/** A set's row. */
export type SkillSetLine = RowOf<ColumnsOf<typeof SkillSets>>;
