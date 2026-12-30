// What a session built, as the one commit that is reviewed and then sent: its messages, and what it added and took out again,
// stay on this machine. Everything here can be done twice. A stop in between is found and only the rest is done.

import { lineRef, wordsOf } from "./landing.ts";
import { type Ask, asking, GITHUB, type Outbox, openOutbox, type Place } from "./outbox.ts";
import { finderOf } from "./privacy.ts";
import { FOUND, lookScript } from "./push-guard.ts";
import type { RunProgram } from "./run.ts";
import { Trouble } from "./trouble.ts";

const LOOK_MS = 120_000;

export type Built = {
	/** The branch the session worked on, and the one it goes to. */
	readonly branch: string;
	readonly base: string;
	/** Where `branch` stands on GitHub, as last seen; `null`: it isn't there. */
	readonly before: string | null;
};

export type Words = {
	/** Its whole message. */
	readonly title: string;
	readonly author: { readonly name: string; readonly email: string };
	/** When it was handed in. The same time makes the same commit. */
	readonly at: string;
};

export type Made =
	| { readonly kind: "made"; readonly commit: string }
	/** GitHub has all of it. */
	| { readonly kind: "nothing" }
	/** The session's branch lacks what GitHub has on it: its files would undo that. */
	| { readonly kind: "behind" }
	/** A repair left others' work on the branch, or none of its own. Begin anew: `commit`, its former one, on `onto`. */
	| { readonly kind: "unfit"; readonly commit: string; readonly onto: string };

export async function makeCommit(
	run: RunProgram,
	place: Place,
	{ branch, base, before, former }: Built & { readonly former: string | null },
	{ title, author, at }: Words,
): Promise<Made> {
	const tip = await asking(run, place.clone)("rev-parse", "--verify", `refs/heads/${branch}^{commit}`);
	const { ask, base: newest } = await openOutbox(run, place, base);
	if (before !== null && !(await holds(ask, tip, before))) return { kind: "behind" };

	const onto = await ask("for-each-ref", "--format=%(objectname)", lineRef(branch));
	if (before === null && former && onto && (await isUnfit(ask, former, tip, onto, newest)))
		return { kind: "unfit", commit: former, onto };

	// The newest of the base that the session has: one that solved a conflict merged it.
	const common = await whatItIsBuiltOn(ask, { tip, onto }, await ask("merge-base", tip, newest));
	const hasNewBase = before === null || !(await holds(ask, before, common));
	const parents = [...(before === null ? [] : [before]), ...(hasNewBase ? [common] : [])];
	const files = await ask("rev-parse", `${tip}^{tree}`);
	if (parents.length === 1 && files === (await ask("rev-parse", `${parents[0]}^{tree}`))) return { kind: "nothing" };

	// Written by hand: “git commit-tree” would take the zone, the name and a signature from the machine's settings.
	const by = `${author.name.replace(/[<>\p{Cc}]/gu, "")} <${author.email}> ${Math.floor(Date.parse(at) / 1000)} +0000`;
	const text = [
		`tree ${files}`,
		...parents.map((parent) => `parent ${parent}`),
		`author ${by}`,
		`committer ${by}`,
		"",
		`${title.replace(/\p{Cc}+/gu, " ").trim()}\n`,
	].join("\n");
	// Into the clone, where its review checks it out.
	const args = ["-C", place.clone, "hash-object", "-t", "commit", "-w", "--stdin"];
	const { code, stdout, stderr } = await run({ program: "git", args, stdin: text, timeoutMs: LOOK_MS });
	if (code !== 0) throw new Trouble(`git could not write the commit: ${lastWords(stderr)}`);
	return { kind: "made", commit: stdout.trim() };
}

/** Whether `tip` has nothing of its own, or other work from below `former` whose change isn't there, under any number. */
async function isUnfit(ask: Ask, former: string, tip: string, ...onto: readonly string[]) {
	// Words don't tell: all versions of a piece have the same. “--cherry-pick” leaves out each commit whose change is there.
	const [here, ...missing] = await Promise.all([
		wordsOf(ask, tip, "--not", ...onto),
		...onto.map((side) => wordsOf(ask, "--cherry-pick", "--right-only", `${side}...${former}^`)),
	]);
	return here.length === 0 || here.some((each) => missing.every((list) => list.includes(each)));
}

/** One that was repaired to fit onto others in the line brings its own part alone, once it has them. */
async function whatItIsBuiltOn(ask: Ask, { tip, onto }: Record<"tip" | "onto", string>, common: string) {
	const hasThem = onto !== "" && (await holds(ask, tip, onto));
	return hasThem && !(await holds(ask, common, onto)) ? onto : common;
}

export type Sending = Built & {
	readonly commit: string;
	/** All commits it brings, where there are more than itself: each was read. */
	readonly commits?: readonly string[];
};

export type Rules = {
	/** Words that may not get out: the private list, and what the machine knows by itself. */
	readonly words: readonly string[];
	/** Passages that may not get out, in plain words. */
	readonly passages: readonly string[];
};

export type No =
	/** Something private is in it, which an agent can take out. */
	| { readonly kind: "refused"; readonly why: string }
	/** Only a person can allow it. */
	| { readonly kind: "asks"; readonly why: string }
	/** Nobody can send it this way. */
	| { readonly kind: "never"; readonly why: string };

/** Looks through all that the commit would bring to GitHub, the branch's name too. `null`: nothing holds it. */
export async function whyNotToSend(run: RunProgram, place: Place, what: Sending, rules: Rules): Promise<No | null> {
	return whatHolds(run, await openOutbox(run, place, what.base), what, rules);
}

async function whatHolds(
	run: RunProgram,
	{ ask, base }: Outbox,
	{ branch, before, commit }: Sending,
	{ words, passages }: Rules,
): Promise<No | null> {
	const by = await ask("show", "--no-patch", "--format=%ae%n%ce", commit);
	if (!by.split("\n").every((email) => email.endsWith("@users.noreply.github.com")))
		throw new Trouble("The commit names an address that isn't GitHub's own for its author.", { isOurs: true });

	const about = [await ask("rev-parse", "--absolute-git-dir"), commit, branch, base, before ?? ""];
	const found = await privateIn(run, about, { words, passages });
	if (found !== null) return { kind: "refused", why: found };

	const kept = await changedIn(ask, commit, ["--text", "--no-textconv", LFS_POINTER]);
	if (kept[0] !== undefined)
		return {
			kind: "never",
			why: `${kept[0]} is kept with Git LFS. The factory can't send such a file: push it by hand.`,
		};
	const [workflow] = await changedIn(ask, commit, ["--", ":(icase).github"]);
	return workflow === undefined
		? null
		: { kind: "asks", why: `it changes ${workflow}, which GitHub acts on by itself` };
}

/** So much of the text is brought over at once. */
const PIECE = 6 * 1024 * 1024;
/** No name is longer: so much of a piece is looked through again with the next one, since a name may go on there. */
const OVERLAP = 4096;

/** What is private in all that a commit brings, in a sentence. The machine looks for what its sessions know; names stay here. */
async function privateIn(
	run: RunProgram,
	about: readonly string[],
	{ words, passages }: Rules,
): Promise<string | null> {
	const script = lookScript(passages);
	const find = finderOf(words);
	let end: Buffer = Buffer.alloc(0);
	for (let from = 0, size = 1; from < size; from += PIECE) {
		const args = ["-s", ...about, String(from + 1), String(PIECE)];
		const { code, stdout, stderr } = await run({ program: "sh", args, stdin: script, timeoutMs: LOOK_MS });
		if (code === FOUND) return stdout;
		const [length = "", text = ""] = stdout.split(/\n(.*)/s);
		const piece = Buffer.from(text, "base64");
		size = Number(length);
		if (code !== 0 || piece.length === 0 || piece.length !== Math.min(PIECE, size - from))
			throw new Trouble(`The commit could not be looked through: ${lastWords(stderr)}`, { retry: true });
		const word = find(Buffer.concat([end, piece]).toString("utf8"));
		if (word !== undefined) return `it holds a word of the private list: “${word}”. Take it out.`;
		const last = piece.subarray(-OVERLAP);
		// From the end of a line or word on: the rest of a longer word would look like a whole one.
		end = last.subarray(last.findIndex((byte) => byte === 0x0a || byte === 0x20) + 1);
	}
	return null;
}

/** The line that a changed file of Git LFS always changes. Its content is uploaded by a hook, and none runs here. */
const LFS_POINTER = "-G^oid sha256:[0-9a-f]{64}$";

/** What `commit` itself changed: what a merge brought along is as one of its parents has it. */
async function changedIn(ask: Ask, commit: string, which: readonly string[]): Promise<readonly string[]> {
	const [, ...parents] = (await ask("rev-list", "--parents", "--max-count=1", commit)).split(" ");
	const plain = ["diff-tree", "-r", "-z", "--name-only", "--no-renames"];
	const lists = await Promise.all(
		parents.map(async (parent) => (await ask(...plain, ...ordered(which, parent, commit))).split("\0")),
	);
	const [first = [], ...others] = lists;
	return first.filter((name) => name !== "" && others.every((list) => list.includes(name)));
}

/** Options stand before the commits, and paths behind them. */
function ordered(which: readonly string[], ...commits: readonly string[]): readonly string[] {
	return which[0] === "--" ? [...commits, ...which] : [...which, ...commits];
}

export type Sent =
	/** Also when an earlier try had sent it. */
	| { readonly kind: "sent" }
	/** GitHub's branch isn't where this commit goes on from: somebody pushed to it or deleted it. */
	| { readonly kind: "moved" }
	| No;

/**
 * Brings exactly the commit to its branch on GitHub, never by force, and sets the session's branch to it. `isAllowed`: a
 * person said yes to this very commit, so nothing asks again; what is private in it holds it all the same.
 */
export async function sendCommit(
	run: RunProgram,
	place: Place,
	what: Sending,
	rules: Rules & { readonly isAllowed: boolean },
): Promise<Sent> {
	const outbox = await openOutbox(run, place, what.base);
	const isThere = (await headOnGitHub(outbox.ask, what.branch)) === what.commit;
	const held = isThere ? null : await bring(run, outbox, what, rules);
	if (held !== null) return held;
	// A row of commits has a branch of its own, which no session worked on.
	if (what.commits === undefined) await settle(run, place, what);
	return { kind: "sent" };
}

/** `null`: GitHub has it. */
async function bring(
	run: RunProgram,
	outbox: Outbox,
	what: Sending,
	{ isAllowed, ...rules }: Rules & { readonly isAllowed: boolean },
): Promise<Exclude<Sent, { readonly kind: "sent" }> | null> {
	const { branch, before, commit } = what;
	const { ask } = outbox;
	if ((await headOnGitHub(ask, branch)) !== before) return { kind: "moved" };
	if (before !== null && !(await holds(ask, commit, before))) return { kind: "moved" };
	await mustBringOnlyItself(outbox, what);
	const no = await whatHolds(run, outbox, what, rules);
	if (no !== null && !(isAllowed && no.kind === "asks")) return no;
	const trouble = await push(ask, what);
	// Whatever git said, such as nothing in time: what GitHub has now counts.
	const now = await headOnGitHub(ask, branch);
	if (now === commit) return null;
	if (now !== before) return { kind: "moved" };
	throw trouble ?? new Trouble(`GitHub doesn't show the new commit of ${branch} yet.`, { retry: true });
}

/** GitHub gets every commit it lacks below the one that is sent, and nobody read those. */
async function mustBringOnlyItself(
	{ ask, base }: Outbox,
	{ before, commit, commits = [commit] }: Sending,
): Promise<void> {
	const most = `--max-count=${commits.length + 1}`;
	const news = await ask("rev-list", most, commit, "--not", base, ...(before === null ? [] : [before]));
	if (news.split("\n").toSorted().join() !== commits.toSorted().join())
		throw new Trouble(`${commit.slice(0, 7)} would bring other commits along that nobody reviewed.`, {
			isOurs: true,
		});
}

/** Without any force: GitHub itself refuses what doesn't go on from its branch. */
async function push(ask: Ask, { branch, commit }: Sending): Promise<Trouble | null> {
	try {
		await ask("push", "--quiet", GITHUB, `${commit}:refs/heads/${branch}`);
		return null;
	} catch (error) {
		if (error instanceof Trouble) return error;
		throw error;
	}
}

/**
 * The session's own commits never get to GitHub. While its branch stands at them, its folder would count as work that is
 * nowhere else, and the next session on it as behind. Its files are the same, so only the branch moves; else it stays.
 */
async function settle(run: RunProgram, { clone }: Place, { branch, commit }: Sending): Promise<void> {
	const ask = asking(run, clone);
	const own = `refs/heads/${branch}`;
	await ask("update-ref", `refs/remotes/origin/${branch}`, commit);
	const tip = await ask("for-each-ref", "--format=%(objectname)", own);
	if (tip === "" || tip === commit) return;
	const [mine, sent] = await Promise.all([ask("rev-parse", `${tip}^{tree}`), ask("rev-parse", `${commit}^{tree}`)]);
	if (mine === sent) await ask("update-ref", own, commit, tip);
}

/** What git itself says; GitHub's other answers are a moment late after a push. */
async function headOnGitHub(ask: Ask, branch: string): Promise<string | null> {
	return (await ask("ls-remote", GITHUB, `refs/heads/${branch}`)).split("\t")[0] || null;
}

/** Whether `other` is in the history of `commit`. One that was never fetched isn't. */
async function holds(ask: Ask, commit: string, other: string): Promise<boolean> {
	if ((await ask("rev-list", "--ignore-missing", "--max-count=1", other)) === "") return false;
	return (await ask("rev-list", "--max-count=1", other, "--not", commit)) === "";
}

function lastWords(stderr: string): string {
	return stderr.trim().replace(/\s+/g, " ").slice(-300);
}
