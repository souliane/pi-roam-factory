// A factory's clone with one session in it, and real git, for the tests of the one commit that goes out for its work.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { TestContext } from "node:test";
import { clone } from "../../engine/gh.ts";
import { makeCommit, sendCommit, whyNotToSend } from "../../engine/one-commit.ts";
import type { Program, Ran, RunProgram } from "../../engine/run.ts";
import { git, openOrigin } from "./played-git.ts";
import { PlayedGitHub } from "./played-github.ts";

export const BRANCH = "factory/7-gift-card";
const AT = "2026-03-04T05:06:07.890Z";
export const WORDS = {
	title: "Add a gift card",
	author: { name: "Dana", email: "1+dana@users.noreply.github.com" },
	at: AT,
};
export const RULES = { words: ["Globex"], passages: ["the nightly job of our biggest client in"] };
export const NOT_ALLOWED = { ...RULES, isAllowed: false };

/** The factory's clone, and the folder of a session that works on `BRANCH`. */
export async function building(test: TestContext) {
	const github = new PlayedGitHub();
	test.after(() => github.remove());
	const work = openOrigin(github);
	const shop = join(github.folder, "shop");
	await clone(github.run, "acme/shop", shop);
	const folder = join(github.folder, "session");
	const place = { clone: shop, address: github.origin };
	git(shop, "worktree", "add", "--quiet", "--no-track", "-b", BRANCH, folder, "origin/main");

	const make = (before: string | null = null, words = WORDS) =>
		makeCommit(github.run, place, { branch: BRANCH, base: "main", before, former: null }, words);
	const made = async (before: string | null = null, words = WORDS) => {
		const answer = await make(before, words);
		assert.equal(answer.kind, "made");
		return answer.kind === "made" ? answer.commit : "";
	};
	const look = (commit: string, words = RULES.words, before: string | null = null) =>
		whyNotToSend(github.run, place, { branch: BRANCH, base: "main", before, commit }, { ...RULES, words });
	const send = (
		commit: string,
		before: string | null = null,
		{ run = github.run, rules = NOT_ALLOWED }: { run?: RunProgram; rules?: typeof NOT_ALLOWED } = {},
	) => sendCommit(run, place, { branch: BRANCH, base: "main", before, commit }, rules);
	const onGitHub = () => git(github.origin, "for-each-ref", "--format=%(objectname)", `refs/heads/${BRANCH}`);
	return { github, work, shop, place, folder, make, made, look, send, onGitHub };
}

export function commit(folder: string, files: Readonly<Record<string, string>>, message = "wip"): string {
	for (const [name, text] of Object.entries(files)) {
		mkdirSync(dirname(join(folder, name)), { recursive: true });
		writeFileSync(join(folder, name), text);
	}
	git(folder, "add", "--all");
	git(folder, "commit", "--quiet", "-m", message);
	return git(folder, "rev-parse", "HEAD");
}

/** Does `instead` in place of the push, or beside it. */
export function atThePush(run: RunProgram, instead: (push: () => Promise<Ran>) => Promise<Ran>): RunProgram {
	return (program: Program) => (program.args.includes("push") ? instead(() => run(program)) : run(program));
}
