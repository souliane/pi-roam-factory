// What is kept of the sets of skills: each at the commit a person took, and where a skill fits. Stored shapes: a change is
// a new version of the table. The job stays at its version for ever: what it finds it writes into the table itself.

import {
	arr,
	bool,
	type ColumnsOf,
	EpochMs,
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
import type { Task } from "./engine/shapes.ts";
import type { SkillWhy } from "./engine/skills-for.ts";
import { factoryPlugin } from "./plugin.ts";
import type { SkillName } from "./steps.ts";

const Strings = arr(str());

const StoredSkill = obj({
	name: str(),
	description: str(),
	requires: Strings,
	path: str(),
	/** What git calls its folder with all that is in it. */
	tree: str(),
	problem: union([str(), nul()]),
});

/** A skill of a set as it is stored. */
export type StoredSkill = Static<typeof StoredSkill>;

/** The sets of a factory. */
export const SkillSets = factoryPlugin.table("skill-sets", {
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
		skills: json(arr(StoredSkill), { version: 1 }),
		/** The newest one that was looked at; `""`: it is the same. */
		newer: str(),
		newerSkills: json(arr(StoredSkill), { version: 1 }),
		/** The look under way, or the last one; one that isn't it counts no more. */
		look: str(),
		looking: bool(),
		/** Why the last look failed; `""`: it didn't. */
		failure: str(),
	},
	key: ["factory", "name"],
	indexes: { by_place: ["factory", "place", "name"] },
});

/** A set's row. */
export type SkillSetLine = RowOf<ColumnsOf<typeof SkillSets>>;

/** Where a person said a skill fits, instead of what is shipped. */
export const SkillFits = factoryPlugin.table("skill-fits", {
	version: 1,
	columns: { factory: FactoryId, skill: str<SkillName>(), files: json(Strings, { version: 1 }) },
	key: ["factory", "skill"],
});

/** One look at a set: the first one takes it as it is, each later one only sees whether it is newer. */
export const SkillLook = factoryPlugin.job("skill-look", {
	version: 1,
	args: obj({ factory: FactoryId, name: str(), look: str() }),
	result: obj({}),
	persist: { resume: "rerun" },
});

const HadSkill = obj({ name: str(), set: str(), commit: str(), why: str<SkillWhy>() });

/** Which skills an agent was given, in their order, and why each. Kept as long as the history of its piece of work. */
export const SessionSkills = factoryPlugin.table("session-skills", {
	version: 1,
	columns: {
		run: str(),
		factory: FactoryId,
		/** The repository in lower case, and the piece of work in it. */
		name: str(),
		key: str(),
		task: str<Task>(),
		at: EpochMs,
		skills: json(arr(HadSkill), { version: 1 }),
	},
	key: ["run"],
	indexes: { by_work: ["factory", "name", "key", "at", "run"] },
});

/** A session that could not be started, since a skill it has to read could not be loaded: until when, and why. */
export const SkillWaits = factoryPlugin.table("skill-waits", {
	version: 1,
	columns: { run: str(), factory: FactoryId, until: EpochMs, why: str() },
	key: ["run"],
	indexes: { by_factory: ["factory", "run"] },
});
