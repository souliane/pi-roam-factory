// The sets of skills a factory gives its agents, as its holders see and change them. Data only.

import { arr, method, nul, obj, type Static, str, union } from "@earendil-works/pi-roam/v1";
import { RepositoryName } from "./repository-name.ts";

/** A git repository with skills, at the commit a person took. */
export const SkillSet = obj({
	repository: RepositoryName,
	/** `null`: it was never fetched. */
	commit: union([str(), nul()]),
});

/** A git repository with skills (see `SkillSet`). */
export type SkillSet = Static<typeof SkillSet>;

/** The state a factory has for them. */
export const skillState = {
	/** By name: of two skills with one name the one of the earlier set counts. */
	skillSets: arr(SkillSet),
};

/** What the methods take, for the store behind them, too. */
export const SKILL_ARGS = { repository: RepositoryName };

/** The methods a factory has for them. */
export const skillMethods = {
	/** Takes a set as it is now; answers once it is fetched. */
	addSkillSet: method(obj(SKILL_ARGS)),
	removeSkillSet: method(obj(SKILL_ARGS)),
	/** Takes what its default branch has now. */
	takeNewestSkills: method(obj(SKILL_ARGS)),
};
