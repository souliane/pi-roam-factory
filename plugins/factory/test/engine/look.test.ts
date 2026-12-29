// What one tick sees of GitHub.
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { look } from "../../engine/look.ts";
import type { RunProgram } from "../../engine/run.ts";
import type { Item, TickInput } from "../../engine/shapes.ts";
import { PlayedGitHub, type PlayedPull } from "./played-github.ts";
import { ITEM, SETTINGS } from "./samples.ts";
import { Shop } from "./shop.ts";

let github: PlayedGitHub;
beforeEach(() => {
	github = new PlayedGitHub();
});
afterEach(() => github.remove());

const NO_PULLS = { data: { repository: { pullRequests: { pageInfo: { hasNextPage: false }, nodes: [] } } } };

function see(loop: TickInput["loop"], values: Partial<TickInput> = {}, run: RunProgram = github.run) {
	return look(run, {
		repository: "acme/shop",
		folder: github.clone,
		loopIsOn: true,
		loopsOn: ["code", "review", "ship"],
		loop,
		now: "2026-12-22T10:10:00Z",
		settings: {
			...SETTINGS,
		},
		items: [],
		tickets: [],
		answers: [],
		runs: [],
		first: [],
		onHold: [],
		...values,
	});
}

function item(number: number | null, values: Partial<Item> = {}): Item {
	return {
		...ITEM,
		key: `acme/shop#${number}`,
		kind: "issue",
		number,
		title: "Add a gift card",
		url: null,
		state: "found",
		head: null,
		branch: null,
		tries: 0,
		since: "2026-12-22T10:00:00Z",
		...values,
	};
}

describe("what a loop works on", () => {
	it("is issues and tickets for the code loop, and pull requests for the others", async () => {
		github.addIssue();
		github.addPull();
		const tickets = [{ key: "ticket:k3", title: "Bump Python", text: "Everywhere." }];

		const code = await see("code", { tickets });
		assert.deepEqual(
			code.things.map(({ number, title }) => [number, title]),
			[
				[7, "Add a gift card"],
				[null, "Bump Python"],
			],
		);
		for (const loop of ["review", "ship"] as const) {
			const seen = await see(loop, { tickets });
			assert.deepEqual(seen.things, seen.pulls);
			assert.deepEqual(
				[...seen.pulls, ...seen.issues].map(({ number }) => number),
				[12, 7],
			);
		}
	});
});

describe("what is no longer on the list", () => {
	it("is asked for one by one, and only what is still being worked on", async () => {
		github.addIssue({ number: 1, open: false });
		github.addIssue({ number: 2 });
		const items = [
			item(1),
			item(2),
			item(3, { state: "closed" }),
			item(4, { kind: "pull" }),
			item(null, { key: "acme/shop#ticket:k3", kind: "ticket" }),
		];

		assert.deepEqual(
			[...(await see("code", { items })).endings],
			[
				["acme/shop#1", "closed"],
				["acme/shop#ticket:k3", "closed"],
			],
		);
	});

	it("is not taken for closed when GitHub still says it is open", async () => {
		const pull = github.addPull({ ended: "merged" });
		const items = [item(12, { kind: "pull" })];
		assert.deepEqual([...(await see("ship", { items })).endings], [["acme/shop#12", "merged"]]);

		pull.ended = null;
		const notListed: RunProgram = async (program) => {
			const ran = await github.run(program);
			const isList = program.args.some((arg) => arg.includes("pullRequests(states: OPEN"));
			return isList ? { ...ran, stdout: JSON.stringify(NO_PULLS) } : ran;
		};
		assert.deepEqual([...(await see("ship", { items }, notListed)).endings], []);
	});

	it("is over when GitHub has it no longer", async () => {
		assert.deepEqual([...(await see("code", { items: [item(1)] })).endings], [["acme/shop#1", "closed"]]);
	});

	it("stops the tick when it can't be asked for", async () => {
		github.refusals = { "issues/1": { stderr: "gh: Bad Gateway (HTTP 502)" } };
		await assert.rejects(see("code", { items: [item(1)] }), { name: "Trouble", retry: true });
	});
});

it("the pull request of an issue is looked for by its branch once it isn't open any more", async () => {
	const branch = "factory/7-add-a-gift-card";
	const items = [item(7, { state: "proposed", branch }), item(8, { state: "found", branch: "factory/8-x" })];
	github.addIssue();
	github.addIssue({ number: 8 });
	const pull = github.addPull({ headRefName: branch });
	assert.deepEqual([...(await see("code", { items })).ownPullEndings], []);

	pull.ended = "merged";
	assert.deepEqual([...(await see("code", { items })).ownPullEndings], [["acme/shop#7", "merged"]]);
	assert.deepEqual([...(await see("review", { items })).ownPullEndings], []);
});

describe("what could not be read is never nothing to do", () => {
	it("an account that may only read", async () => {
		github.repository.viewerPermission = "READ";
		await assert.rejects(see("code"), {
			message: "@dana may only read acme/shop. The factory needs an account that may write there.",
		});
	});

	it("an empty repository", async () => {
		github.repository.defaultBranchRef = null;
		await assert.rejects(see("code"), { message: "acme/shop is empty: it has no default branch yet." });
	});

	it("an answer with a missing field", async () => {
		delete (github.addPull() as Partial<PlayedPull>).mergeable;
		await assert.rejects(see("ship"), {
			message: "GitHub's answer.data.repository.pullRequests.nodes[0] has no “mergeable”.",
		});
	});

	it("an answer nobody knows", async () => {
		github.addPull({ mergeStateStatus: "PURPLE" });
		await assert.rejects(see("ship"), {
			message:
				"GitHub's answer.data.repository.pullRequests.nodes[0].mergeStateStatus is “PURPLE”, which this version of the factory does not know.",
		});
	});

	it("a refusal of any question", async () => {
		github.refusals = { graphql: { stderr: "gh: Something is wrong (HTTP 400)" } };
		await assert.rejects(see("code"), { message: "GitHub said: gh: Something is wrong (HTTP 400)", retry: false });
	});

	it("a repository that isn't there, or that the person may not see", async () => {
		github.refusals = { graphql: { stderr: "gh: Could not resolve to a Repository" } };
		await assert.rejects(see("code"), {
			message: "There is no repository acme/shop on GitHub, or @dana may not see it.",
			retry: false,
		});
	});
});

it("a git that is too old starts nothing, in no loop, and reads nothing of GitHub first", async (t) => {
	const shop = new Shop(t);
	shop.addIssue();
	shop.gitSays = "git version 2.30.6\n";
	for (const loop of ["code", "review", "ship"] as const)
		await assert.rejects(shop.tick(loop), {
			name: "Trouble",
			message:
				"git 2.30.6 on this machine is too old: the factory needs 2.31 or newer, and starts nothing before that.",
			retry: false,
		});
	assert.deepEqual([shop.started.size, shop.calls.length], [0, 0]);

	shop.gitSays = "git version 2.31.0\n";
	await shop.tick("code");
	assert.equal(shop.started.size, 1);
});

it("a look at a repository without news doesn't ask GitHub how the default branch is protected", async (t) => {
	const shop = new Shop(t);
	// Unprotected, so that a look that asked would go on to the rules.
	shop.rest["branches/main"] = { protected: false };
	for (const loop of ["code", "review", "ship"] as const) assert.deepEqual((await shop.tick(loop)).warnings, []);
	assert.notEqual(shop.calls.length, 0);
	const asked = shop.calls.flatMap(({ args }) => args.filter((arg) => /^repos\/.*branches\//.test(arg)));
	assert.deepEqual(asked, []);
});
