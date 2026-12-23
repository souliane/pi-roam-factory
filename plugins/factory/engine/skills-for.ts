// The skills of one session: which it has to read, which it is offered, and why each. What it has to read comes with its
// text, taken from the set's commit; one that can't be had is said, and then the session must not start.

import { git } from "./gh.ts";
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
	/** The names of those it always reads. */
	readonly always: readonly string[];
	/** Those it reads where the repository has one of these files. */
	readonly fits: readonly { readonly skill: string; readonly files: readonly string[] }[];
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
	const all: Placed[] = [];
	for (const { repository, commit } of wish.sets) {
		const from = { repository, ...(await readSkillSet(run, wish.root, repository, commit)) };
		all.push(...from.skills.map((skill) => ({ ...skill, from })));
	}
	const offered = all.filter(({ problem }) => problem === null);
	const fitting = await fittingIn(run, wish, all);
	const needs = withNeeds([...wish.always, ...fitting], offered);
	if (needs.kind === "missing") throw missing(needs, all);
	if (needs.kind === "circle") throw new Trouble(`Skills need each other in a circle: ${needs.names.join(", ")}.`);
	const whyOf = ({ name }: Placed): SkillWhy => {
		if (wish.always.includes(name)) return "always";
		return fitting.includes(name) ? "fits" : "needed";
	};
	const required: GivenSkill[] = [];
	for (const skill of needs.skills) {
		const { folder, commit } = skill.from;
		required.push(given(skill, whyOf(skill), await textOf(run, folder, commit, skill.path)));
	}
	const length = required.reduce((sum, { text }) => sum + (text?.length ?? 0), 0);
	if (length > TEXT_MOST)
		throw new Trouble(`The required skills are too long together: ${length} characters, ${TEXT_MOST} at most.`);
	const names = new Set(required.map(({ name }) => name));
	const others = offered.filter(({ name }, index) => !names.has(name) && firstOf(offered, name) === index);
	return [...required, ...others.map((skill) => given(skill, "offered", null))];
}

function firstOf(skills: readonly Placed[], name: string): number {
	return skills.findIndex(({ name: its }) => its === name);
}

/** The names of the skills whose files the repository has, also of those that can't be used: that has to be said. */
async function fittingIn(run: RunProgram, { folder, fits }: SkillWish, all: readonly Placed[]): Promise<string[]> {
	const names: string[] = [];
	for (const { skill, files } of fits) {
		if (files.length === 0 || !all.some(({ name }) => name === skill)) continue;
		const specs = files.map((file) => `:(glob)${file.includes("/") ? file : `**/${file}`}`);
		if ((await git(run, folder, "ls-files", "--", ...specs)) !== "") names.push(skill);
	}
	return names;
}

function missing({ name, by }: { readonly name: string; readonly by: string | null }, all: readonly Placed[]): Trouble {
	const problem = all.find(({ name: its }) => its === name)?.problem ?? "no set has it";
	const need = by === null ? "" : `, which ${by} needs,`;
	return new Trouble(`The required skill ${name}${need} can't be loaded: ${problem}.`);
}

function given({ name, description, path, from }: Placed, why: SkillWhy, text: string | null): GivenSkill {
	const { repository: set, commit, folder } = from;
	return { name, description, set, commit, why, location: `${folder}/${path}`, text };
}
