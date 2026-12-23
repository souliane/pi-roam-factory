// The sets of skills a factory takes its agents' skills from, as its holders see and change them. Data only.

import { arr, bool, method, nul, obj, opt, type Static, str, union } from "@earendil-works/pi-roam/v1";
import { RepositoryName } from "./repository-name.ts";
import { SkillName } from "./steps.ts";

/** A file, or a pattern of some: `manage.py` anywhere, `web/*.ts` from the top. */
const FilePattern = str({ min: 1, max: 200, pattern: "^[^:\\s/][^:\\s]*$" });
export const FilePatterns = arr(FilePattern, { max: 20 });

/** A commit by its whole name. */
export const Commit = str({ pattern: "^[0-9a-f]{40}$", max: 40 });

const Skill = obj({
	name: str(),
	description: str(),
	requires: arr(str()),
	/** Why it can't be used, with its file and line; `null`: it can. */
	problem: union([str(), nul()]),
	/** Agents have to read it where the repository has one of these files; none: it is only offered. */
	fits: arr(str()),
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
	/** What its default branch has now, once somebody looked; `null`: the same. `changed`: the names of its skills that differ. */
	newer: union([obj({ commit: str(), changed: arr(str()) }), nul()]),
});

/** A git repository with skills (see `SkillSet`). */
export type SkillSet = Static<typeof SkillSet>;

/** The state a factory has for them. */
export const skillState = {
	/** In the order in which they count. */
	skillSets: arr(SkillSet),
	/** Where a person said that a skill has to be read, instead of what is shipped. */
	skillFits: arr(obj({ skill: SkillName, files: arr(str()) })),
};

const ONE = { repository: RepositoryName };
const ADDED = { ...ONE, commit: opt(Commit) };
const NEWER = { ...ONE, commit: Commit };
const ORDER = { repositories: arr(RepositoryName, { max: 100 }) };
const FITS = { skill: SkillName, fits: union([FilePatterns, nul()]) };

/** What the methods take, for the store behind them, too. */
export const SKILL_ARGS = { one: ONE, added: ADDED, newer: NEWER, order: ORDER, fits: FITS };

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
	/** Says in which repositories agents have to read a skill; `null`: as shipped. */
	changeSkillFits: method(obj(FITS)),
};
