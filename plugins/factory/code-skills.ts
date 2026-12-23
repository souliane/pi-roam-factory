// The skills in a factory's code: its sets, each at the commit a person took. Pure.

import { arr, obj, type Static } from "@earendil-works/pi-roam/v1";
import type { Code } from "./code.ts";
import { RepositoryName } from "./repository-name.ts";
import { Commit, type SkillSet } from "./skill-sync.ts";

const SetCode = obj({ repository: RepositoryName, commit: Commit });

/** The sets in `factory.json`. */
export const SetsCode = arr(SetCode, { max: 100 });

/** A set at the commit that counts. */
export type SetCode = Static<typeof SetCode>;

/** The sets as code; one that was never fetched has no commit yet, so nothing can be said about it. */
export function setsCode(sets: readonly SkillSet[]): SetCode[] {
	return sets.flatMap(({ repository, commit }) => (commit === null ? [] : [{ repository, commit }]));
}

/** `code` without a word about skills: the name of a set is a repository's name, and a step can't have its skills without it. */
export function withoutSkills({ skillSets: _sets, steps, ...code }: Code): Code {
	if (steps === undefined) return code;
	return {
		...code,
		steps: Object.fromEntries(Object.entries(steps).map(([step, { skills: _skills, ...set }]) => [step, set])),
	};
}
