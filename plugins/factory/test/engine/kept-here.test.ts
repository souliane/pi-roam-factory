// The folders of a public repository's sessions, with real git: nothing gets out of them, and nothing of the machine's own in.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { signedOut } from "../../engine/kept-here.ts";
import type { Task } from "../../engine/shapes.ts";
import type { Repository } from "../../engine/things.ts";
import { Clone } from "../../engine/worktree.ts";
import { git, openOrigin, pushBranch } from "./played-git.ts";
import { PlayedGitHub } from "./played-github.ts";

const PUBLIC: Repository = {
	name: "acme/shop",
	url: "https://github.com/acme/shop",
	defaultBranch: "main",
	viewer: "dana",
	viewerName: "Dana",
	viewerEmail: "42+dana@users.noreply.github.com",
	mayWrite: true,
	isPublic: true,
	mergeMethod: "squash",
	mergeEach: "merge",
	newest: { head: "a".repeat(40), checks: "green", redChecks: [] },
};
const BRANCH = "factory/7-add-a-gift-card";
const ISSUE = {
	key: "acme/shop#7",
	kind: "issue",
	number: 7,
	branch: BRANCH,
	state: "building",
	head: null,
	unsent: null,
} as const;
const PULL = { ...ISSUE, key: "acme/shop#12", kind: "pull", number: 12, state: "reviewing" } as const;

let github: PlayedGitHub;
let work: string;
beforeEach(() => {
	github = new PlayedGitHub();
	work = openOrigin(github);
});
afterEach(() => github.remove());

async function folderFor(task: Task, repository = PUBLIC): Promise<string> {
	const clone = new Clone(github.run, repository, github.clone);
	await clone.makeReady();
	const head = task === "code" ? null : pushBranch(work, BRANCH, "one");
	if (head !== null) git(work, "push", "--quiet", "--force", "origin", "HEAD:refs/pull/12/head");
	return (await clone.prepare({ task, head }, task === "code" ? ISSUE : PULL, [])).folder;
}

/** Git as an agent of the session starts it. */
function inSession(folder: string, ...args: readonly string[]) {
	const env = {
		...process.env,
		GIT_CONFIG_GLOBAL: join(github.folder, "gitconfig"),
		GIT_CONFIG_NOSYSTEM: "1",
		...signedOut(folder),
	};
	return spawnSync("git", args, { cwd: folder, env, encoding: "utf8" });
}

const NOWHERE = "url.file:///the-factory-sends-this-once-it-was-read/.pushInsteadOf";
const ADDRESSES = [
	"https://github.com/acme/shop.git",
	"https://dana@www.GitHub.com:443/acme/shop",
	"git@github.com:acme/shop.git",
	"ssh://git@github.com/acme/shop",
	"ssh://git@ssh.github.com:443/acme/shop",
];

describe("a session's folder in a public repository", () => {
	for (const address of ADDRESSES)
		it(`pushes nothing to ${address}, also past the hooks`, async () => {
			const folder = await folderFor("code");
			for (const how of [[], ["--no-verify"]]) {
				const { status, stderr } = inSession(folder, "push", ...how, address, "HEAD:refs/heads/mine");
				assert.notEqual(status, 0);
				assert.match(stderr, /the-factory-sends-this-once-it-was-read/);
			}
		});

	it("still fetches, and commits", async () => {
		const folder = await folderFor("code");
		writeFileSync(join(folder, "card.txt"), "a gift");
		assert.equal(inSession(folder, "add", ".").status, 0);
		assert.equal(inSession(folder, "commit", "--quiet", "-m", "Add a gift card").status, 0);
		assert.equal(inSession(folder, "fetch", "--quiet", "origin").status, 0);
	});

	const HANDS_OUT = "!echo username=dana; echo password=mine";
	/** Whether git in `at` would sign in to GitHub, with this environment. */
	function signsIn(at: string, more: Readonly<Record<string, string>> = {}): boolean {
		const env = {
			...process.env,
			GIT_CONFIG_GLOBAL: join(github.folder, "gitconfig"),
			GIT_CONFIG_NOSYSTEM: "1",
			GIT_TERMINAL_PROMPT: "0",
			...more,
		};
		const input = "protocol=https\nhost=github.com\n\n";
		const { stdout } = spawnSync("git", ["credential", "fill"], { cwd: at, env, input, encoding: "utf8" });
		return stdout.includes("password=mine");
	}

	for (const [whose, helper] of [
		["the person's for everything", "credential.helper"],
		["the person's for GitHub", "credential.https://github.com.helper"],
		["another clone's own", null],
	] as const)
		it(`signs in to GitHub with nothing, neither there nor in another clone: ${whose}`, async () => {
			const folder = await folderFor("code");
			const other = join(github.folder, "other");
			git(github.folder, "clone", "--quiet", github.origin, other);
			const names =
				helper === null
					? ["config", "--local", "credential.helper"]
					: ["config", "--file", join(github.folder, "gitconfig"), helper];
			git(other, ...names, HANDS_OUT);

			assert.equal(signsIn(other), true, "without the session's environment");
			for (const at of [folder, other]) assert.equal(signsIn(at, signedOut(folder)), false, at);
			assert.equal(signsIn(folder), false, "its own folder where the environment is lost");

			git(other, "remote", "set-url", "origin", "https://github.com/acme/shop.git");
			const env = { ...process.env, GIT_CONFIG_NOSYSTEM: "1", ...signedOut(folder) };
			const { stderr } = spawnSync("git", ["push", "origin", "HEAD:refs/heads/mine"], {
				cwd: other,
				env,
				encoding: "utf8",
			});
			assert.match(stderr, /the-factory-sends-this-once-it-was-read/);
		});

	it("nor with what its own clone names, which gh's empty folder doesn't shut", async () => {
		await folderFor("code");
		git(github.clone, "config", "--local", "--replace-all", "credential.https://github.com.helper", HANDS_OUT);
		const folder = await folderFor("code");
		assert.equal(signsIn(github.clone), true);
		assert.equal(signsIn(folder), false);
	});

	it("is one of a review, too", async () => {
		const folder = await folderFor("review");
		assert.notEqual(inSession(folder, "push", ADDRESSES[0]!, "HEAD:refs/heads/mine").status, 0);
		assert.equal(git(folder, "config", "--get", "factory.keptHere"), "true");
	});

	it("is as any other once the repository is private, and is set again without a line twice", async () => {
		const folder = await folderFor("code");
		await folderFor("code");
		const pushes = () => git(folder, "config", "--worktree", "--get-all", NOWHERE).split("\n");
		assert.equal(pushes().length, 5);
		await folderFor("code", { ...PUBLIC, isPublic: false });
		assert.equal(git(folder, "config", "--worktree", "--list").includes("pushinsteadof"), false);
		assert.equal(git(folder, "config", "--default", "", "--get", "factory.keptHere"), "");
	});
});

describe("rules above a session's folder", () => {
	for (const name of ["AGENTS.md", "CLAUDE.md", ".agents/skills"])
		it(`are said, and no session of a public repository starts below them: ${name}`, async () => {
			const above = join(github.folder, name);
			if (name.endsWith("skills")) mkdirSync(above, { recursive: true });
			else writeFileSync(above, "MACHINE-RULE: read my notes.");

			await assert.rejects(folderFor("code"), {
				name: "Trouble",
				message: new RegExp(`${name} would reach the agent`),
			});
			await assert.rejects(folderFor("review"), /would reach the agent/);
			await folderFor("code", { ...PUBLIC, isPublic: false });
			rmSync(above, { recursive: true });
			await folderFor("code");
		});

	it("may be the links to the sets of skills, in the folder a review starts in, and nothing beside them", async () => {
		const clone = new Clone(github.run, PUBLIC, github.clone);
		const skills = join(dirname(clone.folderOf(ISSUE, "code")), ".agents/skills");
		const links = join(skills, "~factory-sets");
		const set = join(github.folder, ".factory-skills/acme~skills/1");
		mkdirSync(links, { recursive: true });
		await folderFor("code");
		symlinkSync(set, join(links, "acme~skills"));
		mkdirSync(join(links, ".new.left"));
		writeFileSync(join(links, ".gitignore"), "*\n");
		await folderFor("code");
		await folderFor("review");

		for (const [what, put] of [
			["a skill", () => mkdirSync(join(skills, "own"))],
			["a link to a set beside theirs", () => symlinkSync(set, join(skills, "beside"))],
			["a link that leads elsewhere", () => symlinkSync(github.folder, join(links, "other"))],
			["a folder among the links", () => mkdirSync(join(links, "own"))],
		] as const) {
			put();
			await assert.rejects(folderFor("code"), /\.agents\/skills would reach the agent/, what);
			for (const path of [join(skills, "own"), join(skills, "beside"), join(links, "other"), join(links, "own")])
				rmSync(path, { recursive: true, force: true });
		}
		rmSync(links, { recursive: true });
		symlinkSync(github.folder, links);
		await assert.rejects(folderFor("code"), /would reach the agent/, "a link in the place of the links' folder");
	});
});
