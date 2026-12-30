// Sets of skills for the tests: each a repository in a folder of the test's own, and programs under which GitHub's
// address leads there.

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Program, Ran } from "../../engine/run.ts";
import { git } from "./played-git.ts";
import { PlayedGitHub } from "./played-github.ts";

/** Writes `files` into `folder` and commits them; answers the commit. */
export function commit(folder: string, files: Readonly<Record<string, string>> = {}): string {
	mkdirSync(folder, { recursive: true });
	for (const [path, text] of Object.entries(files)) {
		mkdirSync(dirname(join(folder, path)), { recursive: true });
		writeFileSync(join(folder, path), text);
	}
	if (!existsSync(join(folder, ".git"))) git(folder, "init", "--quiet");
	git(folder, "add", "-A");
	git(folder, "commit", "--quiet", "--allow-empty", "-m", "More");
	return git(folder, "rev-parse", "HEAD");
}

export class PlayedSets {
	fetches = 0;
	/** Those of the sets that aren't public, and those GitHub says nothing of. */
	readonly hidden = new Set<string>();
	readonly silent = new Set<string>();

	readonly root: string;

	constructor(root: string) {
		this.root = root;
	}

	origin(set: string): string {
		return join(this.root, "origins", set);
	}

	/** The head of the set `acme/<set>`. */
	newest(set: string): string {
		return git(this.origin(set), "rev-parse", "HEAD");
	}

	/** The real programs, with GitHub's address leading to the folders. */
	readonly run = async (asked: Program): Promise<Ran> => {
		const { program, args, stdin } = asked;
		if (program === "gh") return this.#gh(asked);
		// As on macOS, where chmod takes all after the mode for files, `--` too.
		if (program === "chmod" && args.indexOf("--") > args.findIndex((arg) => !arg.startsWith("-")))
			return { code: 1, stdout: "", stderr: "chmod: --: No such file or directory" };
		if (args.includes("fetch")) this.fetches += 1;
		const here = args.map((arg) => arg.replace(/^https:\/\/github\.com\/acme\//, `${this.root}/origins/`));
		const { status, stdout, stderr } = spawnSync(program, here, { encoding: "utf8", input: stdin });
		return { code: status ?? 127, stdout, stderr };
	};

	async #gh(asked: Program): Promise<Ran> {
		const set = asked.args.find((arg) => arg.startsWith("name="))?.slice("name=".length) ?? "";
		if (this.silent.has(set)) return { code: 1, stdout: "", stderr: "gh: Bad Gateway (HTTP 502)" };
		const github = new PlayedGitHub();
		github.setMain("SUCCESS", this.newest(set));
		github.repository.isPrivate = this.hidden.has(set);
		const said = await github.run(asked);
		github.remove();
		return said;
	}
}
