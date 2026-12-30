// A set of skills: a git repository with a folder for each, at one commit that a person took. It is fetched once into a
// folder of its own beside the clones, so that agents find what a skill refers to. Before a session starts, a link to it
// is put where Pi looks for skills by itself: Pi lists them, and an agent opens what fits.

import { randomUUID } from "node:crypto";
import { exists, git, makeFolder, moveFolder, readFileThere, realPath, removeFolder, setMode } from "./gh.ts";
import { readRepository } from "./github.ts";
import { holdsUnseen, withSigns } from "./marks.ts";
import type { RunProgram } from "./run.ts";
import { Trouble } from "./trouble.ts";

const SETS = ".factory-skills";
/**
 * Where the links lie, below the folder a session starts in. Pi reads `.agents/skills` in the order of the names, and of
 * two skills with one name the first: `~` comes after every letter, so a repository's own comes before one of a set.
 */
const LINKS = [".agents", "skills", "~factory-sets"] as const;

/** The newest commit of the set's default branch. */
export async function newestSkillSet(run: RunProgram, repository: string): Promise<string> {
	return (await readRepository(run, repository)).newest.head;
}

/** By folder: two sessions that start together would else move a set into the one the other has just fetched. */
const turns = new Map<string, Promise<unknown>>();

/** The folder of the set `repository` at `commit`, below `root`: fetched when it isn't there, or isn't as it was. */
export async function fetchSkillSet(
	run: RunProgram,
	root: string,
	repository: string,
	commit: string,
): Promise<string> {
	if (!/^[0-9a-f]{40}$/.test(commit))
		throw new Trouble(commit === "" ? "It was never fetched: take the newest." : `${commit} is no commit.`);
	const folder = `${root}/${SETS}/${repository.replace("/", "~")}/${commit}`;
	const ready = async () => {
		if (!(await isWhole(run, folder, commit))) await fetchInto(run, folder, repository, commit);
		await mustBeASet(run, folder, repository, commit);
		// Agents work as the same user, so this is no lock: it keeps a script of a skill from leaving files there.
		await setMode(run, "a-w", folder);
	};
	const turn = (turns.get(folder) ?? Promise.resolve()).then(ready, ready);
	turns.set(folder, turn);
	await turn;
	return folder;
}

/**
 * Whether `folder` holds `commit` as it was fetched, as far as git tells: agents work beside it as the same user, so this
 * catches mistakes and no more. A file git was told not to look at has another letter than H.
 */
async function isWhole(run: RunProgram, folder: string, commit: string): Promise<boolean> {
	if (!(await exists(run, `${folder}/.git`))) return false;
	const head = (await git(run, folder, "rev-parse", "HEAD")).trim();
	// By name: a person's settings can have git keep quiet about new files.
	const all = ["--untracked-files=normal", "--ignored"];
	if (head !== commit || (await git(run, folder, "status", "--porcelain", ...all)) !== "") return false;
	return !/^[^H]/m.test(await git(run, folder, "ls-files", "-v"));
}

/** Fetched beside its place and then moved: half a set never stands there. */
async function fetchInto(run: RunProgram, folder: string, repository: string, commit: string): Promise<void> {
	const beside = `${folder}-${randomUUID().slice(0, 8)}`;
	await makeFolder(run, beside);
	try {
		await git(run, beside, "init", "--quiet");
		await git(run, beside, "fetch", "--quiet", "--depth", "1", `https://github.com/${repository}`, commit);
		await git(run, beside, "checkout", "--quiet", "--detach", commit);
		if (await exists(run, folder)) await setMode(run, "u+w", folder);
		await removeFolder(run, folder);
		await moveFolder(run, beside, folder);
	} finally {
		await removeFolder(run, beside);
	}
}

/**
 * It has a skill; no link in it leads out, since Pi follows links; and nothing Pi may tell an agent of it hides something
 * from the person who reads it on GitHub.
 */
async function mustBeASet(run: RunProgram, folder: string, repository: string, commit: string): Promise<void> {
	const listed = (await git(run, folder, "ls-tree", "-r", "-z", commit))
		.split("\0")
		.map((entry) => ({ isLink: entry.startsWith("120000 "), path: entry.slice(entry.indexOf("\t") + 1) }));
	if (!listed.some(({ path }) => /(^|\/)SKILL\.md$/.test(path)))
		throw new Trouble(`${repository} has no skills: no folder in it has a SKILL.md.`);
	const own = await realPath(run, folder);
	for (const { path } of listed.filter(({ isLink }) => isLink))
		if (!(await realPath(run, `${folder}/${path}`)).startsWith(`${own}/`))
			throw new Trouble(`${repository}: ${path} is a link that leads out of the set.`);
	for (const { path } of listed) await mustHideNothing(run, folder, repository, path);
}

/** Pi tells an agent where a skill lies, and offers every Markdown file with a description, not each `SKILL.md` alone. */
async function mustHideNothing(run: RunProgram, folder: string, repository: string, path: string): Promise<void> {
	if (holdsUnseen(path))
		throw new Trouble(`${repository}: the name ${withSigns(path)} has characters that nobody can see.`);
	if (!path.endsWith(".md")) return;
	// As it lies there, which is what Pi reads: through a link, and as git wrote it out.
	const line = unseenLine(await readFileThere(run, `${folder}/${path}`));
	if (line >= 0) throw new Trouble(`${repository}: ${path}, line ${line + 1} has characters that nobody can see.`);
}

/** An escape of a value in double quotes, which writes a character that the file doesn't hold. */
const ESCAPE = /\\(?:\\|[bf]|u[0-9a-fA-F]{4})/g;

/** The first line with something nobody can see, between the `---` of its head also as Pi reads an escape; -1: none. */
function unseenLine(text: string): number {
	const lines = text.replace(/^\uFEFF/, "").split(/\r\n?|\n/);
	const end = lines[0]?.startsWith("---") ? lines.findIndex((line, at) => at > 0 && line.startsWith("---")) : -1;
	return lines.findIndex((line, at) =>
		holdsUnseen(at < end ? line.replace(ESCAPE, (written) => JSON.parse(`"${written}"`)) : line),
	);
}

/** Which sets a session gets, and where. */
export type Linking = {
	/** The folder with the clones: the sets are beside them. */
	readonly root: string;
	/** Where the session starts. */
	readonly folder: string;
	readonly sets: readonly { readonly repository: string; readonly commit: string }[];
	/** Its repository is public: then a set that isn't gets no link. */
	readonly isPublic: boolean;
};

type Link = { readonly name: string; readonly to: string };

/**
 * Puts a link to each set below `folder`, and takes away those of the sets it gets no more. Answers what an agent there
 * starts without, each in a sentence.
 */
export async function linkSkillSets(
	run: RunProgram,
	{ root, folder, sets, isPublic }: Linking,
): Promise<readonly string[]> {
	const without: string[] = [];
	const unless = async (what: string, attempt: () => Promise<void>) => {
		try {
			await attempt();
		} catch (error) {
			if (!(error instanceof Trouble)) throw error;
			without.push(`Agents start without ${what} here: ${error.message}`);
		}
	};
	const links: Link[] = [];
	for (const { repository, commit } of sets)
		await unless(`the skills of ${repository}`, async () => {
			// What can't be found out isn't given: then the question itself fails.
			if (isPublic && !(await readRepository(run, repository)).isPublic) return;
			const to = await fetchSkillSet(run, root, repository, commit);
			links.push({ name: repository.toLowerCase().replace("/", "~"), to });
		});
	await unless("your sets of skills", () => putLinks(run, folder, `${root}/${SETS}`, links));
	return without;
}

/**
 * `$1`: the folder of the links, `$2`: the folder of the sets; then each link's name and where it leads. A new link is put
 * over the old one in one step, and only then is what has no set any more taken away, so a review at work never finds
 * nothing. What is no link into the sets is the repository's own: it stays, and its name is said.
 *
 * The `.gitignore` there keeps git from showing or taking the links. It is nearer to them than any of the repository's,
 * which could take their folder back, so it wins over them all. Pi skips a name with a dot.
 */
const PUT = `set -e
at=$1 sets=$2
shift 2
mkdir -p -- "$at"
[ -e "$at/.gitignore" ] || [ -L "$at/.gitignore" ] || printf '*\\n' > "$at/.gitignore"
ours() { case $(readlink -- "$1") in "$sets"/*) ;; *) false ;; esac; }
names=/
while [ $# -gt 0 ]; do
	names=$names$1/
	if ours "$at/$1" || { [ ! -e "$at/$1" ] && [ ! -L "$at/$1" ]; }; then
		new=$(mktemp -d "$at/.new.XXXXXX")
		ln -s -- "$2" "$new/$1"
		mv -f -- "$new/$1" "$at/"
		rmdir -- "$new"
	else
		printf '%s\\n' "$1"
	fi
	shift 2
done
for link in "$at"/*; do
	case $names in */"\${link##*/}"/*) ;; *) ! ours "$link" || rm -f -- "$link" ;; esac
done`;

async function putLinks(run: RunProgram, folder: string, sets: string, links: readonly Link[]): Promise<void> {
	const at = [folder, ...LINKS].join("/");
	// Nothing to put and nothing to take away.
	if (links.length === 0 && !(await exists(run, at))) return;
	await mustLieWithin(run, folder);
	const args = ["-c", PUT, "sh", at, sets, ...links.flatMap(({ name, to }) => [name, to])];
	const { code, stdout, stderr } = await run({ program: "sh", args, timeoutMs: 60_000 });
	if (code !== 0) throw new Trouble(`The links in ${at} can't be made: ${stderr.trim().slice(-300)}`);
	const [taken] = stdout.split("\n");
	if (taken !== "") throw new Trouble(`${at}/${taken} is there already and isn't the factory's: take it out.`);
}

/** A repository's `.agents/skills` can be a link to anywhere, the home folder's skills even: nothing goes through such one. */
async function mustLieWithin(run: RunProgram, folder: string): Promise<void> {
	let deepest = folder;
	for (const part of LINKS) {
		if (!(await exists(run, `${deepest}/${part}`))) break;
		deepest = `${deepest}/${part}`;
	}
	const [real, own] = await Promise.all([realPath(run, deepest), realPath(run, folder)]);
	if (real !== own && !real.startsWith(`${own}/`))
		throw new Trouble(`${deepest} leads to ${real}, outside ${folder}: let it lead to a folder within.`);
}
