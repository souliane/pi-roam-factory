// Several pieces of work as one row of commits, each on top of the one before it, so that one run of the checks does for all.
// Each stays the commit it is, with its title: only where it doesn't stand on the newest state yet, it is set onto that. A
// piece that doesn't fit is told so, and nobody solves anything here.

import { git } from "./gh.ts";
import { type Ask, GITHUB, type Outbox, openOutbox, type Place } from "./outbox.ts";
import type { Ran, RunProgram } from "./run.ts";
import { LANDING_PREFIX, type Pull } from "./things.ts";
import { Trouble } from "./trouble.ts";

const JOIN_MS = 120_000;

export type Piece = { readonly key: string; readonly branch: string; readonly commit: string };

/** `isOnBase`: the commit it was read as goes on from the base itself, so it could go out alone, just as it is. */
type Fit = Piece & { readonly isOnBase: boolean };

/** `commit`: its own. `onto`: the commit it doesn't fit onto, which its repair has in the clone. */
export type Conflict = Readonly<Record<"key" | "commit" | "onto", string>> & { readonly files: readonly string[] };

export type Joined = {
	/** Those that fit, in their order, each with its commit in the row. */
	readonly fits: readonly Fit[];
	readonly conflicts: readonly Conflict[];
	/** Everything of it is there already. */
	readonly empty: readonly string[];
	/** Its one commit goes on from something that is neither there nor before it in the line, so it holds only a part of it. */
	readonly parts: readonly string[];
};

/**
 * Sets `pieces` one onto the other: on `open`, a branch of ours on GitHub, or else on the newest commit of `base`. `null`: git
 * here is too old for that (2.38 is the first that can).
 */
export async function joinPieces(
	run: RunProgram,
	place: Place,
	{ base, open }: { readonly base: string; readonly open: string | null },
	pieces: readonly Piece[],
): Promise<Joined | null> {
	const outbox = await openOutbox(run, place, base);
	const { ask } = outbox;
	let tip = open === null ? outbox.base : await fetched(ask, open);
	const fits: Fit[] = [];
	const conflicts: Conflict[] = [];
	const empty: string[] = [];
	const { whole, parts } = await wholeOnes(outbox, pieces);
	for (const { isOnBase, ...piece } of whole) {
		const set = await setOnto(run, outbox, tip, piece.commit);
		if (set === null) return null;
		if (set.kind === "empty") empty.push(piece.key);
		else if (set.kind === "conflict") {
			await handOver(run, place, outbox, { branch: piece.branch, onto: tip });
			conflicts.push({ key: piece.key, commit: piece.commit, onto: tip, files: set.files });
		} else {
			tip = set.commit;
			fits.push({ ...piece, commit: tip, isOnBase });
		}
	}
	return { fits, conflicts, empty, parts };
}

/**
 * Which of `pieces` can't be merged into `base` any more, tried as `joinPieces` does it; their repair gets the commit to
 * begin anew on, and nothing else changes. One repaired to fit onto others isn't built on `base` itself: it clashes until
 * those are merged, so it isn't tried. A git before 2.41 can't be told the .gitattributes, so it finds nothing.
 */
export async function clashesWithBase(
	run: RunProgram,
	place: Place,
	base: string,
	pieces: readonly Piece[],
): Promise<readonly Conflict[]> {
	const outbox = await openOutbox(run, place, base);
	const conflicts: Conflict[] = [];
	for (const { key, branch, commit } of pieces) {
		if (!(await isIn(outbox.ask, outbox.base, `${commit}^@`))) continue;
		const set = await setOnto(run, outbox, outbox.base, commit, { needsAttributes: true });
		if (set?.kind !== "conflict") continue;
		await handOver(run, place, outbox, { branch, onto: outbox.base });
		conflicts.push({ key, commit, onto: outbox.base, files: set.files });
	}
	return conflicts;
}

/**
 * The keys of those of `pieces` that were repaired onto work which one of `pulls` still has, and neither `base` nor the one
 * on `open` does. Set onto those without it they may clash, and their repair, which has it, would hand it in as theirs.
 */
export async function builtOnOpen(
	run: RunProgram,
	place: Place,
	{ base, open }: { readonly base: string; readonly open: string | null },
	pulls: readonly Pick<Pull, "branch" | "head">[],
	pieces: readonly Piece[],
): Promise<readonly string[]> {
	const { ask, base: newest } = await openOutbox(run, place, base);
	const beyondBase = async (commits: readonly string[]): Promise<readonly string[]> =>
		commits.length === 0 ? [] : wordsOf(ask, ...commits, "--not", newest);
	const under = await Promise.all(pieces.map(({ commit }) => beyondBase([`${commit}^@`])));
	if (under.every((each) => each.length === 0)) return [];
	// By their commits: a branch may be gone a moment before GitHub's list says so.
	await ask("fetch", "--quiet", "--no-tags", GITHUB, ...pulls.map(({ head }) => head));
	const here = await beyondBase(pulls.filter(({ branch }) => branch === open).map(({ head }) => head));
	const there = (await beyondBase(pulls.map(({ head }) => head))).filter((each) => !here.includes(each));
	return pieces.filter((_, at) => under[at]?.some((each) => there.includes(each))).map(({ key }) => key);
}

/** A commit that is set onto another one is a new one, so it is known by its author, its time and its words. */
export async function wordsOf(ask: Ask, ...which: readonly string[]): Promise<readonly string[]> {
	return (await ask("log", "--no-show-signature", "--format=%ae %at %s", ...which)).split("\n").filter(Boolean);
}

async function isIn(ask: Ask, base: string, commit: string): Promise<boolean> {
	return (await ask("rev-list", "--max-count=1", commit, "--not", base)) === "";
}

/** Those whose one commit holds all of their work, and the keys of the others. */
async function wholeOnes({ ask, base }: Outbox, pieces: readonly Piece[]) {
	const whole: Fit[] = [];
	const parts: string[] = [];
	for (const piece of pieces) {
		const isOnBase = await isIn(ask, base, `${piece.commit}^@`);
		if (isOnBase || (await isOnTheLine(ask, piece))) whole.push({ ...piece, isOnBase });
		else parts.push(piece.key);
	}
	return { whole, parts };
}

/** Whether it goes on from exactly what it was to be repaired on. */
async function isOnTheLine(ask: Ask, { branch, commit }: Piece): Promise<boolean> {
	const others = await ask("for-each-ref", "--format=%(objectname)", lineRef(branch));
	return others !== "" && (await ask("rev-list", "--parents", "--max-count=1", commit)) === `${commit} ${others}`;
}

async function fetched(ask: Ask, branch: string): Promise<string> {
	const own = `refs/factory/open/${branch}`;
	await ask("fetch", "--quiet", "--no-tags", GITHUB, `+refs/heads/${branch}:${own}`);
	return ask("rev-parse", own);
}

type Step =
	| { readonly kind: "set"; readonly commit: string }
	| { readonly kind: "conflict"; readonly files: readonly string[] }
	| { readonly kind: "empty" };

/** What `commit` changed against the one before it, once more on `tip`. `null`: git here is too old for that. */
async function setOnto(
	run: RunProgram,
	{ ask, folder, base }: Outbox,
	tip: string,
	commit: string,
	{ needsAttributes = false } = {},
): Promise<Step | null> {
	const [parent, treeOfTip, tree] = await Promise.all(
		[`${commit}^`, `${tip}^{tree}`, `${commit}^{tree}`].map((each) => ask("rev-parse", each)),
	);
	if (parent === undefined || treeOfTip === undefined || tree === undefined) throw new TypeError("git said nothing");
	if (tree === (await ask("rev-parse", `${parent}^{tree}`))) return { kind: "empty" };
	if (parent === tip) return { kind: "set", commit };
	const raw = await ask("cat-file", "commit", commit);
	// A merge starts from what both have in common: so `tip` is written as one that goes on from the same as `commit`.
	const here = await write(run, folder, onto(raw, treeOfTip, parent));
	const { code, stdout, stderr } = await merge(run, { folder, base, needsAttributes }, here, commit);
	const [merged = "", ...files] = stdout.split("\0").filter(Boolean);
	if (code === 1 && merged !== "") return { kind: "conflict", files };
	if (code === 129 || /usage: git merge-tree/.test(stderr)) return null;
	if (code !== 0)
		throw new Trouble(`git could not set ${commit.slice(0, 7)} onto the rest: ${stderr.trim().slice(-300)}`);
	if (merged === treeOfTip) return { kind: "empty" };
	return { kind: "set", commit: await write(run, folder, onto(raw, merged, tip)) };
}

/**
 * What the repository says in its .gitattributes on `base` holds, such as that a list keeps the lines of both sides: a folder
 * without files doesn't read that by itself. A git before 2.41 can't be told: it goes without, or with `needsAttributes`
 * doesn't merge at all.
 */
async function merge(
	run: RunProgram,
	{ folder, base, needsAttributes }: Pick<Outbox, "folder" | "base"> & { readonly needsAttributes?: boolean },
	here: string,
	commit: string,
): Promise<Ran> {
	const merging = ["merge-tree", "--write-tree", "--name-only", "--no-messages", "-z", here, commit];
	const start = (...by: readonly string[]) =>
		run({ program: "git", args: [`--git-dir=${folder}`, ...by, ...merging], timeoutMs: JOIN_MS });
	const merged = await start(`--attr-source=${base}`);
	return !needsAttributes && /unknown option: --attr-source/.test(merged.stderr) ? start() : merged;
}

/** The same commit, with other files and on another one: its author, its time and its words stay. */
function onto(raw: string, tree: string, parent: string): string {
	const [, rest = ""] = /^tree .*\n(?:parent .*\n)*([\s\S]*)$/.exec(raw) ?? [];
	return `tree ${tree}\nparent ${parent}\n${rest}\n`;
}

async function write(run: RunProgram, folder: string, text: string): Promise<string> {
	const args = [`--git-dir=${folder}`, "hash-object", "-t", "commit", "-w", "--stdin"];
	const { code, stdout, stderr } = await run({ program: "git", args, stdin: text, timeoutMs: JOIN_MS });
	if (code !== 0) throw new Trouble(`git could not write the commit: ${stderr.trim().slice(-300)}`);
	return stdout.trim();
}

/** Where the outbox keeps what a piece is to be repaired on. */
export function lineRef(branch: string): string {
	return `refs/factory/line/${branch}`;
}

/** The outbox remembers it for the piece's next commit, and the clone gets it for the agent. */
async function handOver(
	run: RunProgram,
	{ clone }: Place,
	{ ask, folder }: Outbox,
	{ branch, onto }: { readonly branch: string; readonly onto: string },
): Promise<void> {
	const ref = lineRef(branch);
	await ask("update-ref", ref, onto);
	await git(run, clone, "fetch", "--quiet", "--no-tags", folder, `+${ref}:${ref}`);
}

export type Landing = { readonly branch: string; readonly title: string; readonly text: string };

/** The same pieces always make the same: after a stop in between it is found again. */
export function landingOf(tip: string, words: readonly { readonly title: string; readonly text: string }[]): Landing {
	const branch = `${LANDING_PREFIX}${tip.slice(0, 8)}`;
	const [only, another] = words;
	if (only !== undefined && another === undefined) return { branch, title: only.title, text: only.text };
	const [shortest = ""] = words.map(({ title }) => title).toSorted((a, b) => a.length - b.length);
	const parts = words.map(({ title, text }) => `## ${title}\n\n${text}`);
	return {
		branch,
		title: `${shortest} (and ${words.length - 1} more)`,
		text: [`${words.length} finished pieces of work, a commit each. Each was reviewed by itself.`, ...parts].join(
			"\n\n",
		),
	};
}
