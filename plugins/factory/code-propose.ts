// What a factory proposes to the repository with its code: what was changed here only, and in a public one no name that
// people outside don't know. Pure.

import { equal } from "@earendil-works/pi-roam/v1";
import type { Code, Now } from "./code.ts";
import type { Change } from "./code-change.ts";
import { difference, gone } from "./code-difference.ts";
import { type Before, changed, sameValue, sorted } from "./code-three.ts";
import type { SkillName } from "./steps.ts";

/** Names nobody may read in the repository with the code, of repositories and sets of skills, and of skills. */
export type Hidden = { readonly repositories: readonly string[]; readonly skills: readonly string[] };

const NONE: Hidden = { repositories: [], skills: [] };

/** What to hide in the repository with the code: nothing where only its people read it. */
export function hiddenIn(
	isPublic: boolean,
	{ repositories, skillSets, skillFits, steps }: Pick<Now, "repositories" | "skillSets" | "skillFits" | "steps">,
): Hidden {
	if (!isPublic) return NONE;
	// `public` is `null` until it is known. Whether a set is public nobody looked, unless it is worked on, too.
	const known = new Set(
		repositories.filter((each) => each.public === true).map(({ repository }) => repository.toLowerCase()),
	);
	const isKnown = ({ repository }: { readonly repository: string }) => known.has(repository.toLowerCase());
	const shown = new Set(skillSets.filter(isKnown).flatMap(({ skills }) => skills.map(({ name }) => name)));
	const named = [
		...skillSets.flatMap(({ skills }) => skills.map(({ name }) => name)),
		...skillFits.map(({ skill }) => skill),
		...steps.flatMap(({ skills }) => skills ?? []),
	];
	return {
		repositories: [...repositories, ...skillSets]
			.filter((each) => !isKnown(each))
			.map(({ repository }) => repository),
		skills: [...new Set(named)].filter((name) => !shown.has(name)),
	};
}

/** What to propose: the changes, the code with them, and the names that were left out. */
export type Proposing = {
	readonly changes: readonly Change[];
	readonly code: Code;
	readonly hidden: readonly string[];
};

/** What to propose to the repository: the changes made only here, without what is `hidden`. */
export function toPropose(before: Before, there: Code, here: Code, hidden: Hidden = NONE): Proposing {
	const { kept } = sorted(before, there, here);
	const all = [...difference(there, here), ...gone(there, here)].filter((change) =>
		kept.some((other) => sameValue(change, other)),
	);
	const secret = secretsOf(there, hidden);
	const shown = all.map((change) => without(change, secret));
	const changes = shown.flatMap(({ left }) => (left === null ? [] : [left]));
	return {
		changes,
		code: changes.reduce(changed, there),
		hidden: [...new Set(shown.flatMap(({ names }) => names))],
	};
}

type Secret = { readonly repository: (name: string) => boolean; readonly skill: (name: string) => boolean };

/** Whether a name is hidden. One that stands `there` already is no secret any more. */
function secretsOf({ repositories = [], skillSets = [], skillFits = [], steps = {} }: Code, hidden: Hidden): Secret {
	const names = [...repositories, ...skillSets.map(({ repository }) => repository)].map((name) => name.toLowerCase());
	const skills = [
		...skillFits.map(({ skill }) => skill),
		...Object.values(steps).flatMap((step) => step.skills ?? []),
	].map(String);
	return {
		repository: (name) => hidden.repositories.includes(name) && !names.includes(name.toLowerCase()),
		skill: (name) => hidden.skills.includes(name) && !skills.includes(name),
	};
}

/** What is `left` of a change, `null`: nothing; `names`: what was taken out of it. */
type Left = { readonly left: Change | null; readonly names: readonly string[] };

function without(change: Change, secret: Secret): Left {
	const all: Left = { left: change, names: [] };
	switch (change.kind) {
		case "new-repository":
		case "skill-set":
			return secret.repository(change.repository) ? { left: null, names: [change.repository] } : all;
		case "skill-fits":
			return secret.skill(change.skill) ? { left: null, names: [change.skill] } : all;
		case "skill-order":
			return { left: ordered(change, secret), names: [] };
		case "step":
			return change.field === "skills" && change.to !== null ? chosen(change, change.to, secret) : all;
		default:
			return all;
	}
}

type Of<Kind extends Change["kind"]> = Extract<Change, { readonly kind: Kind }>;

/** The order of the sets that may be named; which were left out, the sets themselves tell. */
function ordered(change: Of<"skill-order">, secret: Secret): Change | null {
	const from = change.from.filter((name) => !secret.repository(name));
	const to = change.to.filter((name) => !secret.repository(name));
	return equal(from, to) ? null : { ...change, from, to };
}

/** The skills of a step that may be named. With none left nothing is said: an empty list would mean that it reads none. */
function chosen(change: Of<"step"> & { readonly field: "skills" }, wanted: readonly SkillName[], secret: Secret): Left {
	const names = wanted.filter(secret.skill);
	if (names.length === 0) return { left: change, names };
	const to = wanted.filter((name) => !names.includes(name));
	return { left: to.length === 0 || equal(to, change.from) ? null : { ...change, to }, names };
}
