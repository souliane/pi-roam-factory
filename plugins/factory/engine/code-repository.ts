// The repository that holds a factory's code: reads its files as they stand on the default branch, and proposes others
// as a pull request. It needs no clone: a handful of small texts come and go through GitHub's own interface.

import type { Answer } from "./answer.ts";
import { askIfThere, askRest, sendRest } from "./gh.ts";
import { readRepository } from "./github.ts";
import { whatIsPrivateIn } from "./privacy.ts";
import type { RunProgram } from "./run.ts";
import { Trouble } from "./trouble.ts";

/** A text file by its path. */
export type TextFile = { readonly path: string; readonly text: string };

/** A commit, and its page. */
export type Commit = { readonly head: string; readonly url: string };

/** What stands on the default branch. */
export type CodeLook = {
	readonly commit: Commit;
	/** `null`: the same commit as before, so nothing was read. */
	readonly files: readonly TextFile[] | null;
	/** The pull request asked about, once it is merged or closed; `""`: it is still open, or none was asked about. */
	readonly over: string;
	/** Whether everybody can read it. */
	readonly isPublic: boolean;
};

/** What to look for. */
export type Look = {
	/** The commit that is known already. */
	readonly known: string;
	/** The page of the pull request that was proposed last; `""`: none. */
	readonly proposed: string;
	/** Which files are read. */
	readonly which: (path: string) => boolean;
};

/** More than any factory's code has. */
const FILES_MOST = 300;
const BYTES_MOST = 200_000;

/** A file that can be run is none of ours: a plain text. */
const PLAIN_FILE = "100644";

/** Reads the files that `which` names, unless the default branch still stands at `known`. */
export async function lookAtCode(run: RunProgram, name: string, { known, proposed, which }: Look): Promise<CodeLook> {
	const { url, newest, isPublic } = await readRepository(run, name);
	const commit = { head: newest.head, url: `${url}/commit/${newest.head}` };
	const over = proposed === "" || (await isOpen(run, name, proposed)) ? "" : proposed;
	if (newest.head === known) return { commit, files: null, over, isPublic };
	const tree = await askRest(run, `repos/${name}/git/trees/${newest.head}?recursive=1`);
	if (tree.at("truncated").flag) throw new Trouble(`${name} has too many files to look for a factory's code in it.`);
	const wanted = tree
		.at("tree")
		.list.filter((entry) => entry.at("type").text === "blob" && which(entry.at("path").text));
	if (wanted.length > FILES_MOST) throw new Trouble(`${name} has more than ${FILES_MOST} files of a factory's code.`);
	const files: TextFile[] = [];
	for (const entry of wanted) files.push(await readFile(run, name, entry));
	return { commit, files, over, isPublic };
}

async function isOpen(run: RunProgram, name: string, page: string): Promise<boolean> {
	const pull = await askRest(run, `repos/${name}/pulls/${page.slice(page.lastIndexOf("/") + 1)}`);
	return pull.at("state").text === "open";
}

async function readFile(run: RunProgram, name: string, entry: Answer): Promise<TextFile> {
	const path = entry.at("path").text;
	if (entry.at("size").number > BYTES_MOST) throw new Trouble(`${path} in ${name} is too large.`);
	const blob = await askRest(run, `repos/${name}/git/blobs/${entry.at("sha").text}`);
	return { path, text: Buffer.from(blob.at("content").text, "base64").toString("utf8") };
}

/** What to propose: files that are new or changed, and paths of those that go. */
export type Proposal = {
	readonly title: string;
	readonly body: string;
	readonly branch: string;
	readonly files: readonly TextFile[];
	readonly gone: readonly string[];
	/** Words that never get into a public repository. */
	readonly privateWords: readonly string[];
};

/** Opens a pull request with `proposal`, or finds it, and answers its page. Nothing private and no secret goes along. */
export async function proposeCode(run: RunProgram, name: string, proposal: Proposal): Promise<string> {
	const { title, body, branch, files, privateWords } = proposal;
	const { isPublic, mayWrite, defaultBranch: base, newest } = await readRepository(run, name);
	if (!mayWrite) throw new Trouble(`You may not write to ${name}.`);
	const words = isPublic ? privateWords : [];
	for (const text of [title, body, ...files.map((file) => `${file.path}\n${file.text}`)]) {
		const found = whatIsPrivateIn(text, { words, tickets: [], passages: [] });
		if (found !== null) throw new Trouble(`Not proposed: it would put ${found} into ${name}.`);
	}
	const at = `repos/${name}`;
	// A run that broke off may have made it already.
	const [made] = (await askRest(run, `${at}/pulls?state=all&head=${name.split("/")[0]}:${branch}`)).list;
	if (made !== undefined) return made.at("html_url").text;
	if ((await askIfThere(run, `${at}/git/ref/heads/${branch}`)) === null) await push(run, at, proposal, newest.head);
	const pull = await sendRest(run, "POST", `${at}/pulls`, { title, body, head: branch, base });
	return pull.at("html_url").text;
}

/** Makes the branch of `proposal` on top of commit `on`. */
async function push(run: RunProgram, at: string, { title, branch, files, gone }: Proposal, on: string): Promise<void> {
	const base_tree = (await askRest(run, `${at}/git/commits/${on}`)).at("tree", "sha").text;
	const tree = await sendRest(run, "POST", `${at}/git/trees`, {
		base_tree,
		tree: [
			...files.map(({ path, text }) => ({ path, mode: PLAIN_FILE, type: "blob", content: text })),
			...gone.map((path) => ({ path, mode: PLAIN_FILE, type: "blob", sha: null })),
		],
	});
	const commit = await sendRest(run, "POST", `${at}/git/commits`, {
		message: title,
		tree: tree.at("sha").text,
		parents: [on],
	});
	await sendRest(run, "POST", `${at}/git/refs`, { ref: `refs/heads/${branch}`, sha: commit.at("sha").text });
}
