// Real git for the tests: what GitHub would hold as a folder beside the clone, and a person who pushes to it.

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import type { PlayedGitHub } from "./played-github.ts";

// The shell of an agent has settings of git in its environment, which git reads above any a test sets. Without their
// count it reads none of them.
delete process.env.GIT_CONFIG_COUNT;

/** A real repository to clone and to fetch from, with one commit on main. Answers a clone of it to push from. */
export function openOrigin(github: PlayedGitHub): string {
	const work = join(github.folder, "work");
	mkdirSync(github.origin, { recursive: true });
	git(github.origin, "init", "--bare", "--quiet");
	git(github.folder, "clone", "--quiet", github.origin, work);
	writeFileSync(join(work, "README.md"), "# Shop\n");
	git(work, "add", ".");
	git(work, "commit", "--quiet", "-m", "Open the shop");
	git(work, "push", "--quiet", "origin", "HEAD:main");
	// GitHub names main's newest commit: what the engine compares a piece with has to be one that git has.
	github.setMain("SUCCESS", git(work, "rev-parse", "HEAD"));
	return work;
}

/** Commits `text` on `branch`, from where `work` stands, and pushes it. Answers the commit. */
export function pushBranch(work: string, branch: string, text: string): string {
	git(work, "checkout", "--quiet", "-B", branch);
	writeFileSync(join(work, "README.md"), text);
	git(work, "commit", "--quiet", "-am", text);
	git(work, "push", "--quiet", "--force", "origin", `HEAD:${branch}`);
	return git(work, "rev-parse", "HEAD");
}

/** What a person does with git. Without a folder of its own a test would work in this very repository, and push from it. */
export function git(folder: string, ...args: readonly string[]): string {
	if (!isAbsolute(folder)) throw new Error(`“${folder}” is no folder of a test: git ${args.join(" ")}`);
	const dana = ["-c", "user.name=Dana", "-c", "user.email=dana@acme.example", "-c", "init.defaultBranch=main"];
	const env = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };
	const { status, stdout, stderr } = spawnSync("git", ["-C", folder, ...dana, ...args], { env, encoding: "utf8" });
	if (status !== 0) throw new Error(`git ${args.join(" ")}: ${stderr}`);
	return stdout.trim();
}

/** The name of the folder the engine gives to the sessions that build and repair on `branch`. */
export function workFolder(branch: string): string {
	return `work-${branch.replace("/", "-")}-${createHash("sha256").update(branch).digest("hex").slice(0, 8)}`;
}
