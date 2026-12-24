// The sets of skills a factory takes its agents' skills from, as its holders see and change them. Data only.

import { arr, bool, method, nul, obj, opt, type Static, str, union } from "@earendil-works/pi-roam/v1";
import { RepositoryName } from "./repository-name.ts";

/** A commit by its whole name. */
export const Commit = str({ pattern: "^[0-9a-f]{40}$", max: 40 });

const Skill = obj({
	name: str(),
	description: str(),
	requires: arr(str()),
	/** Why it can't be used, with its file and line; `null`: it can. */
	problem: union([str(), nul()]),
	/** Agents have to read it where the repository has one of these files, as it says itself; none: it is only offered.
	 *  `null`: nobody has read that since the update from 0.0.2. */
	paths: union([arr(str()), nul()]),
});

/** A git repository with skills, at the commit a person took. */
export const SkillSet = obj({
	repository: RepositoryName,
	/** `null`: it wasn't fetched yet. */
	commit: union([str(), nul()]),
	looking: bool(),
	/** Why it could not be fetched or looked at. */
	failure: union([str(), nul()]),
	/** Of two skills with one name the one of the earlier set counts. */
	skills: arr(Skill),
	/** What its default branch has now, once somebody looked; `null`: the same. `changed`: the names of its skills that differ;
	 *  `paths`: those that would have to be read elsewhere than now; `lost`: those no agent could have any more, and why, `null`: they
	 *  are no longer in it. */
	newer: union([
		obj({
			commit: str(),
			changed: arr(str()),
			paths: arr(obj({ name: str(), before: arr(str()), after: arr(str()) })),
			lost: arr(obj({ name: str(), why: union([str(), nul()]) })),
		}),
		nul(),
	]),
});

/** A git repository with skills (see `SkillSet`). */
export type SkillSet = Static<typeof SkillSet>;

/** The state a factory has for them. */
export const skillState = {
	/** In the order in which they count. */
	skillSets: arr(SkillSet),
};

const ONE = { repository: RepositoryName };
const ADDED = { ...ONE, commit: opt(Commit) };
const NEWER = { ...ONE, commit: Commit };
const ORDER = { repositories: arr(RepositoryName, { max: 100 }) };

/** What the methods take, for the store behind them, too. */
export const SKILL_ARGS = { one: ONE, added: ADDED, newer: NEWER, order: ORDER };

/** The methods a factory has for them. */
export const skillMethods = {
	/** Takes a set as it is now, or at `commit`, also when it is there already. Answers at once; `skillSets` tells the rest. */
	addSkillSet: method(obj(ADDED)),
	removeSkillSet: method(obj(ONE)),
	/** Looks whether there is a newer one; changes nothing. */
	lookAtSkillSet: method(obj(ONE)),
	/** Takes the newer one that was looked at. */
	takeNewerSkills: method(obj(NEWER)),
	/** Puts the sets in this order; one it doesn't name comes after them. */
	orderSkillSets: method(obj(ORDER)),
};
