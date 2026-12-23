// A set of skills: a git repository with a folder for each, at one commit that a person took. It is fetched once into a
// folder of its own beside the clones, so that agents find what a skill refers to; the skills' own texts are read from the
// commit and not from the folder, where somebody could have changed them.

import { randomUUID } from "node:crypto";
import { posix } from "node:path";
import { askIfThere, exists, git, makeFolder, moveFolder, removeFolder } from "./gh.ts";
import { readRepository } from "./github.ts";
import type { RunProgram } from "./run.ts";
import { type Head, headOf } from "./skill-head.ts";
import { Trouble } from "./trouble.ts";

const SETS = ".factory-skills";
const FILE = "SKILL.md";
const SKILLS_MOST = 200;

/** A skill of a set. */
export type SetSkill = Omit<Head, "kind"> & {
	/** Its SKILL.md in the set. */
	readonly path: string;
	/** What git calls its folder with all that is in it: another one once anything in it changed. */
	readonly tree: string;
	/** Why it can't be used; `null`: it can. */
	readonly problem: string | null;
};

export type SkillSet = { readonly commit: string; readonly folder: string; readonly skills: readonly SetSkill[] };

/** The newest commit of the set's default branch. */
export async function newestSkillSet(run: RunProgram, repository: string): Promise<string> {
	return (await readRepository(run, repository)).newest.head;
}

/** The set `repository` at `commit`, below `root`: fetched when it isn't there, or isn't as it was. */
export async function readSkillSet(
	run: RunProgram,
	root: string,
	repository: string,
	commit: string,
): Promise<SkillSet> {
	if (!/^[0-9a-f]{40}$/.test(commit)) throw new Trouble(`${commit} is no commit.`);
	const folder = `${root}/${SETS}/${repository.replace("/", "~")}/${commit}`;
	if (!(await isWhole(run, folder, commit))) await fetchInto(run, folder, repository, commit);
	const listed = await git(run, folder, "ls-tree", "-r", "-z", "--name-only", commit);
	const paths = listed.split("\0").filter((path) => /^([^/]+\/){1,2}SKILL\.md$/.test(path));
	if (paths.length === 0) throw new Trouble(`${repository} has no skills: no folder in it has a ${FILE}.`);
	if (paths.length > SKILLS_MOST) throw new Trouble(`${repository} has more than ${SKILLS_MOST} skills.`);
	const skills: SetSkill[] = [];
	for (const path of paths) {
		const tree = (await git(run, folder, "rev-parse", `${commit}:${posix.dirname(path)}`)).trim();
		skills.push(skillAt({ path, tree }, await textOf(run, folder, commit, path), skills));
	}
	return { commit, folder, skills };
}

/** A file of a set as it is at its commit. */
export function textOf(run: RunProgram, folder: string, commit: string, path: string): Promise<string> {
	return git(run, folder, "show", `${commit}:${path}`);
}

/**
 * Whether `folder` holds `commit` as it was fetched, as far as git tells: agents work beside it as the same user, so this
 * catches mistakes and no more. A file git was told not to look at has another letter than H.
 */
async function isWhole(run: RunProgram, folder: string, commit: string): Promise<boolean> {
	if (!(await exists(run, `${folder}/.git`))) return false;
	const head = (await git(run, folder, "rev-parse", "HEAD")).trim();
	if (head !== commit || (await git(run, folder, "status", "--porcelain", "--ignored")) !== "") return false;
	return !/^[^H]/m.test(await git(run, folder, "ls-files", "-v"));
}

/**
 * GitHub hands out every commit of all forks under a repository's name, also one of a stranger's pull request. Only what is
 * on the default branch was let in by the people who may write there.
 */
async function mustBeItsOwn(run: RunProgram, repository: string, commit: string): Promise<void> {
	const newest = await newestSkillSet(run, repository);
	if (newest === commit) return;
	const compared = await askIfThere(run, `repos/${repository}/compare/${newest}...${commit}`);
	if (compared?.at("status").text === "behind") return;
	throw new Trouble(
		`${commit.slice(0, 7)} isn't on the default branch of ${repository}: anybody could have written it, so it isn't taken.`,
	);
}

/** Fetched beside its place and then moved: half a set never stands there. */
async function fetchInto(run: RunProgram, folder: string, repository: string, commit: string): Promise<void> {
	await mustBeItsOwn(run, repository, commit);
	const beside = `${folder}-${randomUUID().slice(0, 8)}`;
	await makeFolder(run, beside);
	try {
		await git(run, beside, "init", "--quiet");
		await git(run, beside, "fetch", "--quiet", "--depth", "1", `https://github.com/${repository}`, commit);
		await git(run, beside, "checkout", "--quiet", "--detach", commit);
		await removeFolder(run, folder);
		await moveFolder(run, beside, folder);
	} finally {
		await removeFolder(run, beside);
	}
}

type At = Pick<SetSkill, "path" | "tree">;

function skillAt({ path, tree }: At, text: string, before: readonly SetSkill[]): SetSkill {
	const head = headOf(text, path.split("/").at(-2) ?? "");
	if (head.kind === "fault") {
		const problem = `${path}, line ${head.line}: ${head.text}`;
		return { name: path.split("/").at(-2) ?? "", description: "", requires: [], paths: [], path, tree, problem };
	}
	const { name, description, requires, paths } = head;
	const other = before.find(({ name: its }) => its === name);
	const problem = other === undefined ? null : `${path} and ${other.path} have the same name`;
	return { name, description, requires, paths, path, tree, problem };
}
