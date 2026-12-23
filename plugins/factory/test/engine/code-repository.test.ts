// What the engine asks GitHub about the repository with a factory's code, and what it sends there.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { lookAtCode, type Proposal, proposeCode } from "../../engine/code-repository.ts";
import type { Program, Ran } from "../../engine/run.ts";

const NAME = "acme/factory";
const HEAD = "a".repeat(40);

/** GitHub with one repository; `sent`: what was written there. */
function github({ isPrivate = true, permission = "WRITE", branch = false, pulls = 0 } = {}) {
	const asked: string[] = [];
	const sent: { path: string; body: unknown }[] = [];
	const answers: Record<string, unknown> = {
		[`repos/${NAME}/git/trees/${HEAD}?recursive=1`]: {
			truncated: false,
			tree: [
				{ type: "blob", path: "factory.json", sha: "b1", size: 20 },
				{ type: "tree", path: "loops", sha: "t1" },
				{ type: "blob", path: "loops/coding.md", sha: "b2", size: 20 },
				{ type: "blob", path: "README.md", sha: "b3", size: 20 },
			],
		},
		[`repos/${NAME}/git/blobs/b1`]: { content: Buffer.from('{ "ü": 1 }').toString("base64") },
		[`repos/${NAME}/git/blobs/b2`]: { content: Buffer.from("Build.\n").toString("base64") },
		[`repos/${NAME}/git/commits/${HEAD}`]: { tree: { sha: "t1" } },
		[`repos/${NAME}/git/trees`]: { sha: "t2" },
		[`repos/${NAME}/git/commits`]: { sha: "c2" },
		[`repos/${NAME}/git/refs`]: {},
		[`repos/${NAME}/git/ref/heads/factory/code-1`]: {},
		[`repos/${NAME}/pulls`]: { html_url: `https://github.com/${NAME}/pull/1` },
		[`repos/${NAME}/pulls?state=all&head=acme:factory/code-1`]: Array.from({ length: pulls }, () => ({
			html_url: `https://github.com/${NAME}/pull/1`,
		})),
		[`repos/${NAME}/pulls/1`]: { state: "open" },
		[`repos/${NAME}/pulls/2`]: { state: "closed" },
		graphql: {
			data: {
				viewer: { login: "dana", name: "Dana", databaseId: 1 },
				repository: {
					nameWithOwner: NAME,
					url: `https://github.com/${NAME}`,
					isPrivate,
					viewerPermission: permission,
					viewerDefaultMergeMethod: "MERGE",
					defaultBranchRef: { name: "main", target: { oid: HEAD, statusCheckRollup: null } },
				},
			},
		},
	};
	const run = async ({ args, stdin }: Program): Promise<Ran> => {
		const path = args.find((arg) => arg.startsWith("repos/") || arg === "graphql") ?? "";
		asked.push(path);
		if (stdin !== undefined) sent.push({ path, body: JSON.parse(stdin) });
		if (path.includes("/git/ref/") && !branch) return { code: 1, stdout: "", stderr: "gh: Not Found (HTTP 404)" };
		return { code: 0, stdout: JSON.stringify(answers[path]), stderr: "" };
	};
	return { run, asked, sent };
}

const PROPOSAL: Proposal = {
	title: "Change the factory",
	body: "- Agents at once: 4",
	branch: "factory/code-1",
	files: [{ path: "factory.json", text: "{}\n" }],
	gone: ["loops/coding.md"],
	privateWords: ["Initech"],
};

describe("the repository with a factory's code", () => {
	it("is read whole at a new commit, and only its files", async () => {
		const { run } = github();
		assert.deepEqual(
			await lookAtCode(run, NAME, { known: "", proposed: "", which: (path) => path !== "README.md" }),
			{
				commit: { head: HEAD, url: `https://github.com/${NAME}/commit/${HEAD}` },
				files: [
					{ path: "factory.json", text: '{ "ü": 1 }' },
					{ path: "loops/coding.md", text: "Build.\n" },
				],
				over: "",
				isPublic: false,
			},
		);
	});

	it("costs one question while nothing changed", async () => {
		const { run, asked } = github();
		assert.equal((await lookAtCode(run, NAME, { known: HEAD, proposed: "", which: () => true })).files, null);
		assert.deepEqual(asked, ["graphql"]);
	});

	it("tells once the pull request proposed last is merged or closed", async () => {
		for (const [number, over] of [
			[1, ""],
			[2, `https://github.com/${NAME}/pull/2`],
		] as const) {
			const look = { known: HEAD, proposed: `https://github.com/${NAME}/pull/${number}`, which: () => true };
			assert.equal((await lookAtCode(github().run, NAME, look)).over, over);
		}
	});

	it("gets a pull request from a branch of its own", async (t) => {
		const { run, sent } = github();
		assert.equal(await proposeCode(run, NAME, PROPOSAL), `https://github.com/${NAME}/pull/1`);
		t.assert.snapshot(sent);
	});

	it("gets one pull request, also when a run broke off after the branch or after the pull request", async () => {
		const [afterBranch, afterPull] = [github({ branch: true }), github({ branch: true, pulls: 1 })];
		for (const { run } of [afterBranch, afterPull])
			assert.equal(await proposeCode(run, NAME, PROPOSAL), `https://github.com/${NAME}/pull/1`);
		assert.deepEqual(
			[afterBranch, afterPull].map(({ sent }) => sent.map(({ path }) => path)),
			[[`repos/${NAME}/pulls`], []],
		);
	});

	it("gets no secret, no private word where everybody reads, and nothing from who may not write", async () => {
		const secret = { ...PROPOSAL, files: [{ path: "loops/a.md", text: `Use ghp_${"a".repeat(36)}` }] };
		const named = { ...PROPOSAL, body: "- New loop: Initech" };
		for (const [seen, proposal, why] of [
			[github(), secret, /something that looks like a secret/],
			[github({ isPrivate: false }), named, /the word “Initech” from the private list/],
			[github({ permission: "READ" }), PROPOSAL, /may not write/],
		] as const) {
			await assert.rejects(proposeCode(seen.run, NAME, proposal), why);
			assert.deepEqual(seen.sent, []);
		}
		await proposeCode(github().run, NAME, named);
	});
});
