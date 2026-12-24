// The skills of one session: which it has to read, which it is offered, and why each. What it has to read comes with its
// text, taken from the set's commit; one that can't be had is said, and then the session must not start.

import { git } from "./gh.ts";
import { readRepository } from "./github.ts";
import type { RunProgram } from "./run.ts";
import { withNeeds } from "./skill-needs.ts";
import { readSkillSet, type SetSkill, type SkillSet, textOf } from "./skill-set.ts";
import { Trouble } from "./trouble.ts";

/** More than this in a first message helps no agent. */
const TEXT_MOST = 200_000;

/** What is set for a step, and the sets in their order: of two skills with one name the first counts. */
export type SkillWish = {
	/** The folder with the clones: the sets are beside them. */
	readonly root: string;
	/** Where the session works. */
	readonly folder: string;
	readonly sets: readonly { readonly repository: string; readonly commit: string }[];
	/** Its repository is public: then a set that isn't gives it nothing. */
	readonly isPublic: boolean;
	/** The names of those it always reads. */
	readonly always: readonly string[];
};

/** Why a session has a skill: chosen for the step, by the repository's files, needed by another one, or only offered. */
export type SkillWhy = "always" | "fits" | "needed" | "offered";

export type GivenSkill = {
	readonly name: string;
	readonly description: string;
	readonly set: string;
	readonly commit: string;
	readonly why: SkillWhy;
	/** Its SKILL.md on the machine. */
	readonly location: string;
	/** `null`: only offered. */
	readonly text: string | null;
};

type Placed = SetSkill & { readonly from: SkillSet & { readonly repository: string } };

/** The skills of a session; trouble names a required one that can't be had. */
export async function skillsFor(run: RunProgram, wish: SkillWish): Promise<readonly GivenSkill[]> {
	const { all, hidden } = await placed(run, wish);
	const offered = all.filter(({ problem }) => problem === null);
	const needs = withNeeds(wish.always, offered);
	if (needs.kind === "missing") throw missing(needs, all, hidden);
	if (needs.kind === "circle") throw new Trouble(`Skills need each other in a circle: ${needs.names.join(", ")}.`);
	let required = await withTexts(run, needs.skills);
	if (lengthOf(required) > TEXT_MOST)
		throw new Trouble(`The required skills are too long together: more than ${TEXT_MOST} characters.`);
	// What the head of one skill says must never hold up the work: where it can't be had whole, it is only offered.
	const fitting: string[] = [];
	for (const name of await fittingIn(run, wish.folder, offered)) {
		const more = withNeeds([...wish.always, ...fitting, name], offered);
		const read = more.kind === "all" ? await withTexts(run, more.skills) : [];
		if (more.kind !== "all" || lengthOf(read) > TEXT_MOST) continue;
		fitting.push(name);
		required = read;
	}
	const whyOf = ({ name }: Placed): SkillWhy => {
		if (wish.always.includes(name)) return "always";
		return fitting.includes(name) ? "fits" : "needed";
	};
	const names = new Set(required.map(({ skill: { name } }) => name));
	const others = offered.filter(({ name }, index) => !names.has(name) && firstOf(offered, name) === index);
	return [
		...required.map(({ skill, text }) => given(skill, whyOf(skill), text)),
		...others.map((skill) => given(skill, "offered", null)),
	];
}

/** The skills of the sets. `hidden`: the sets left out, since they aren't public and what the session makes gets so. */
async function placed(run: RunProgram, { sets, root, isPublic }: SkillWish) {
	const all: Placed[] = [];
	const hidden: string[] = [];
	for (const { repository, commit } of sets) {
		if (isPublic && !(await readRepository(run, repository)).isPublic) hidden.push(repository);
		else {
			const from = { repository, ...(await readSkillSet(run, root, repository, commit)) };
			all.push(...from.skills.map((skill) => ({ ...skill, from })));
		}
	}
	return { all, hidden };
}

type Read = { readonly skill: Placed; readonly text: string };

function withTexts(run: RunProgram, skills: readonly Placed[]): Promise<Read[]> {
	return Promise.all(
		skills.map(async (skill) => ({
			skill,
			text: await textOf(run, skill.from.folder, skill.from.commit, skill.path),
		})),
	);
}

function lengthOf(read: readonly Read[]): number {
	return read.reduce((sum, { text }) => sum + text.length, 0);
}

function firstOf(skills: readonly Placed[], name: string): number {
	return skills.findIndex(({ name: its }) => its === name);
}

/** The names of the skills that say themselves that a file here calls for them, the first of each name. */
async function fittingIn(run: RunProgram, folder: string, all: readonly Placed[]): Promise<string[]> {
	const names: string[] = [];
	for (const [index, { name, paths }] of all.entries()) {
		if (paths.length === 0 || firstOf(all, name) !== index) continue;
		const specs = paths.map((path) => `:(glob)${path.includes("/") ? path : `**/${path}`}`);
		if ((await git(run, folder, "ls-files", "--", ...specs)) !== "") names.push(name);
	}
	return names;
}

function missing(
	{ name, by }: { readonly name: string; readonly by: string | null },
	all: readonly Placed[],
	hidden: readonly string[],
): Trouble {
	const without =
		hidden.length === 0
			? ""
			: `, and this repository is public, so it gets none of ${hidden.join(", ")}, which isn't`;
	const problem = all.find(({ name: its }) => its === name)?.problem ?? `no set has it${without}`;
	const need = by === null ? "" : `, which ${by} needs,`;
	return new Trouble(`The required skill ${name}${need} can't be loaded: ${problem}.`);
}

function given({ name, description, path, from }: Placed, why: SkillWhy, text: string | null): GivenSkill {
	const { repository: set, commit, folder } = from;
	return { name, description, set, commit, why, location: `${folder}/${path}`, text };
}
