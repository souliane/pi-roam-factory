// The skills in a factory's code: its sets, each at the commit a person took, and where a skill has to be read. Pure.

import { arr, equal, obj, type Static } from "@earendil-works/pi-roam/v1";
import type { Code } from "./code.ts";
import { RepositoryName } from "./repository-name.ts";
import { inOrder } from "./skill-order.ts";
import { Commit, FilePatterns, type SkillSet } from "./skill-sync.ts";
import { SkillName } from "./steps.ts";

const SetCode = obj({ repository: RepositoryName, commit: Commit });
const FitsCode = obj({ skill: SkillName, files: FilePatterns });

/** The skills' part of `factory.json`. */
export const SKILL_FIELDS = { sets: arr(SetCode, { max: 100 }), fits: arr(FitsCode, { max: 1000 }) };

/** A set at the commit that counts. */
export type SetCode = Static<typeof SetCode>;

/** Where a person said that a skill has to be read. */
export type FitsCode = Static<typeof FitsCode>;

/** One change of the skills; `null`: the set isn't there, or the skill has to be read where it is shipped. */
export type OfSkills =
	| {
			readonly kind: "skill-set";
			readonly repository: string;
			readonly from: string | null;
			readonly to: string | null;
	  }
	/** The names of the sets in the order in which they count. */
	| { readonly kind: "skill-order"; readonly from: readonly string[]; readonly to: readonly string[] }
	| {
			readonly kind: "skill-fits";
			readonly skill: SkillName;
			readonly from: readonly string[] | null;
			readonly to: readonly string[] | null;
	  };

/** The sets as code; one that was never fetched has no commit yet, so nothing can be said about it. */
export function setsCode(sets: readonly SkillSet[]): SetCode[] {
	return sets.flatMap(({ repository, commit }) => (commit === null ? [] : [{ repository, commit }]));
}

const sameName = (a: string) => (each: SetCode) => each.repository.toLowerCase() === a.toLowerCase();

/** The change of order that is left once every set of `to` is there; the new ones come last. */
function orderChange({ skillSets: before = [] }: Code, { skillSets: wanted }: Code): OfSkills[] {
	if (wanted === undefined) return [];
	const news = wanted.filter(({ repository }) => !before.some(sameName(repository)));
	const from = [...before, ...news].map(({ repository }) => repository);
	const to = inOrder(
		[...before, ...news],
		wanted.map(({ repository }) => repository),
	).map((set) => set.repository);
	return equal(from, to) ? [] : [{ kind: "skill-order", from, to }];
}

/** The changes that bring what `to` says of the skills. */
export function skillChanges(from: Code, to: Code): OfSkills[] {
	return [
		...(to.skillSets ?? []).flatMap(({ repository, commit }): OfSkills[] => {
			const before = from.skillSets?.find(sameName(repository))?.commit ?? null;
			return before === commit ? [] : [{ kind: "skill-set", repository, from: before, to: commit }];
		}),
		...orderChange(from, to),
		...(to.skillFits ?? []).flatMap(({ skill, files }): OfSkills[] => {
			const before = from.skillFits?.find((each) => each.skill === skill)?.files ?? null;
			return equal(before, files) ? [] : [{ kind: "skill-fits", skill, from: before, to: files }];
		}),
	];
}

/** What `from` says of the skills and `to`, which says something about them, no more. */
export function skillsGone(from: Code, to: Code): OfSkills[] {
	const { skillSets: sets, skillFits: fits } = to;
	return [
		...(from.skillSets ?? [])
			.filter(({ repository }) => sets?.some(sameName(repository)) === false)
			.map(({ repository, commit }): OfSkills => ({ kind: "skill-set", repository, from: commit, to: null })),
		...(from.skillFits ?? [])
			.filter(({ skill }) => fits?.some((each) => each.skill === skill) === false)
			.map(({ skill, files }): OfSkills => ({ kind: "skill-fits", skill, from: files, to: null })),
	];
}

/** `code` after `change`. */
export function withSkills(code: Code, change: OfSkills): Code {
	if (change.kind === "skill-order") return { ...code, skillSets: inOrder(code.skillSets ?? [], change.to) };
	if (change.kind === "skill-fits") {
		const { skill, to: files } = change;
		const others = (code.skillFits ?? []).filter((each) => each.skill !== skill);
		return { ...code, skillFits: files === null ? others : [...others, { skill, files: [...files] }] };
	}
	const { repository, to: commit } = change;
	const sets = code.skillSets ?? [];
	const isIt = sameName(repository);
	if (commit === null) return { ...code, skillSets: sets.filter((each) => !isIt(each)) };
	// The order of the sets counts: one that is there keeps its place.
	const next = sets.some(isIt)
		? sets.map((each) => (isIt(each) ? { ...each, commit } : each))
		: [...sets, { repository, commit }];
	return { ...code, skillSets: next };
}

/** `code` without a word about skills: the name of a set is a repository's name, and a step can't have its skills without it. */
export function withoutSkills({ skillSets: _sets, skillFits: _fits, steps, ...code }: Code): Code {
	if (steps === undefined) return code;
	return {
		...code,
		steps: Object.fromEntries(Object.entries(steps).map(([step, { skills: _skills, ...set }]) => [step, set])),
	};
}
