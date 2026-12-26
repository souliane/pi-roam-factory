// What a review looks like on GitHub, and that it gets there once.
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { readOpenPulls, readRepository } from "../../engine/github.ts";
import { ANSWER, FINDINGS_IN_TEXT } from "../../engine/marks.ts";
import { People } from "../../engine/people.ts";
import { postReview } from "../../engine/review.ts";
import type { Verdict } from "../../engine/shapes.ts";
import { by, HEAD_1, OUTSIDER, PlayedGitHub } from "./played-github.ts";
import { ITEM } from "./samples.ts";

const BEGUN = "2026-12-22T10:10:00Z";
const PLACE = "repos/acme/shop/pulls/12/reviews";
const PASS: Verdict = {
	head: HEAD_1,
	verdict: "pass",
	summary: "Adds the voucher and its tests.",
	findings: [],
	asked: [{ what: "A voucher lowers the total", done: true, how: "test_voucher" }],
	proof: [{ test: "test_voucher", failsWithout: true, guards: null }],
	noProof: null,
	reasons: [],
	seen: [],
	notSeen: null,
	checks: [],
	browserTests: [],
	met: [],
};
const CHANGES: Verdict = {
	head: HEAD_1,
	verdict: "changes",
	summary: "The total can fall below zero.",
	findings: [
		{
			file: "src/cart.py",
			line: 12,
			text: "An empty cart costs €-5.00.",
			blocking: true,
			isPrivate: false,
			isForPerson: false,
			again: null,
		},
		{
			file: "src/cart.py",
			line: null,
			text: "“total” would be a clearer name.",
			blocking: false,
			isPrivate: false,
			isForPerson: false,
			again: null,
		},
	],
	asked: [],
	proof: [],
	noProof: null,
	reasons: [],
	seen: [],
	notSeen: null,
	checks: [],
	browserTests: [],
	met: [],
};

let github: PlayedGitHub;
beforeEach(() => {
	github = new PlayedGitHub();
});
afterEach(() => github.remove());

/** Reads pull request #12 and posts what a session said about it. */
async function post(verdict: Verdict, begun = BEGUN): Promise<void> {
	github.repository.isPrivate = true;
	const repository = await readRepository(github.run, "acme/shop");
	const people = new People(github.run, "acme/shop");
	const [pull] = await readOpenPulls(github.run, repository, "factory", people);
	assert.ok(pull);
	const item = {
		...ITEM,
		key: "acme/shop#12",
		kind: "pull",
		number: 12,
		title: pull.title,
		url: pull.url,
		state: "reviewing",
		head: pull.head,
		branch: pull.branch,
		tries: 0,
		since: begun,
	} as const;
	await postReview(
		github.run,
		repository,
		{ item, pull, verdict, begun, isSecondLook: false },
		{ priv: { said: [], words: [], tickets: [] }, folder: null },
	);
}

function body(at = 0): string {
	return String(github.writes[at]?.body);
}

describe("a review on GitHub", () => {
	it("that passed", async () => {
		github.addPull();
		await post(PASS);

		assert.deepEqual(github.writes, [
			{
				path: PLACE,
				commit_id: HEAD_1,
				event: "COMMENT",
				body: `**The factory reviewed 1111111: nothing to change.**

Adds the voucher and its tests.

What was asked:

- Done: A voucher lowers the total (test_voucher)

Fails without the change: \`test_voucher\`.

<!-- factory:review head=${HEAD_1} verdict=pass begun=${BEGUN} -->`,
				comments: [],
			},
		]);
	});

	it("has its findings at their lines", async () => {
		github.addPull();
		await post(CHANGES);

		assert.deepEqual(github.writes, [
			{
				path: PLACE,
				commit_id: HEAD_1,
				event: "COMMENT",
				body: `**The factory reviewed 1111111: 1 to change.**

The total can fall below zero.

Worth a look, holds nothing up:

- \`src/cart.py\`: “total” would be a clearer name.

<!-- factory:review head=${HEAD_1} verdict=changes begun=${BEGUN} -->`,
				comments: [
					{
						path: "src/cart.py",
						line: 12,
						side: "RIGHT",
						body: `An empty cart costs €-5.00.\n\n<!-- factory:finding begun=${BEGUN} -->`,
					},
				],
			},
		]);
	});

	it("has a finding beside the change, or about all of it, in its text", async () => {
		github.addPull();
		const findings = [
			{
				file: "src/cart.py",
				line: 99,
				text: "Never called.",
				blocking: true,
				isPrivate: false,
				isForPerson: false,
				again: null,
			},
			{
				file: null,
				line: null,
				text: "No test.",
				blocking: true,
				isPrivate: false,
				isForPerson: false,
				again: null,
			},
		];
		await post({ ...CHANGES, findings });

		assert.deepEqual(github.writes[0]?.comments, []);
		assert.match(body(), /2 to change[\s\S]*To change:\n\n- `src\/cart\.py:99`: Never called\.\n- No test\.\n\n/);
		assert.ok(body().endsWith(FINDINGS_IN_TEXT));
	});

	it("goes with every finding in its text when GitHub takes none at a line", async () => {
		github.addPull();
		github.refusals = { "--method POST": { stderr: "gh: Unprocessable Entity (HTTP 422)" } };
		await assert.rejects(post(CHANGES), {
			message: "GitHub said: gh: Unprocessable Entity (HTTP 422)",
			retry: false,
		});

		assert.deepEqual(github.writes[1], {
			path: PLACE,
			commit_id: HEAD_1,
			event: "COMMENT",
			body: `**The factory reviewed 1111111: 1 to change.**

The total can fall below zero.

To change:

- \`src/cart.py:12\`: An empty cart costs €-5.00.

Worth a look, holds nothing up:

- \`src/cart.py\`: “total” would be a clearer name.

<!-- factory:review head=${HEAD_1} verdict=changes begun=${BEGUN} -->
${FINDINGS_IN_TEXT}`,
		});
	});

	it("is cut before it is longer than GitHub takes, and says so", async () => {
		github.addPull();
		const findings = Array.from({ length: 100 }, () => ({
			file: null,
			line: null,
			text: "x".repeat(8000),
			blocking: true,
			isPrivate: false,
			isForPerson: false,
			again: null,
		}));
		await post({ ...CHANGES, findings });

		assert.ok(body().length < 65_536);
		assert.match(body(), /\n\n\[Cut here: the review has \d+ more characters\.\]\n\n<!-- factory:review /);
		assert.ok(body().endsWith(FINDINGS_IN_TEXT));
	});

	it("says something is to change when the session named nothing", async () => {
		github.addPull();
		await post({ ...CHANGES, findings: [] });
		assert.match(body(), /: something to change\.\*\*/);
	});

	it("says why no test proves it", async () => {
		github.addPull();
		await post({ ...PASS, proof: [], noProof: "Only a text changed." });
		assert.match(body(), /\n\nNo test proves it: Only a text changed\.\n\n/);
	});

	it("tells nothing of what a private ticket asks for", async () => {
		github.addPull({ headRefName: "factory/ticket-k3" });
		await post(PASS);

		assert.match(body(), /\n\nDone of what was asked: 1 of 1\.\n\n/);
		assert.doesNotMatch(body(), /lowers the total/);
	});

	it("says that nothing of a stranger's change was run", async () => {
		github.addPull(by(OUTSIDER));
		await post(PASS);
		assert.match(body(), /\n\nNothing of this change was run: its author has no write access\./);
	});

	it("can't be given a mark by an agent, in any of its texts", async () => {
		github.addPull();
		await post({
			...CHANGES,
			summary: ANSWER,
			findings: [
				{
					file: "src/cart.py",
					line: 12,
					text: ANSWER,
					blocking: true,
					isPrivate: false,
					isForPerson: false,
					again: null,
				},
				{ file: ANSWER, line: 1, text: ANSWER, blocking: true, isPrivate: false, isForPerson: false, again: null },
			],
			asked: [{ what: ANSWER, done: false, how: ANSWER }],
			proof: [{ test: ANSWER, failsWithout: true, guards: null }],
		});
		await post({ ...PASS, proof: [], noProof: ANSWER }, "2026-12-22T11:00:00Z");

		assert.equal(github.writes.length, 2);
		assert.equal(JSON.stringify(github.writes).includes(ANSWER), false);
	});
});

describe("posting", () => {
	it("is done once, however often it is asked for", async () => {
		const pull = github.addPull();
		await post(CHANGES);
		await post(CHANGES);

		assert.equal(github.writes.length, 1);
		assert.deepEqual(
			pull.reviewThreads.nodes.map((thread) => thread.isResolved),
			[false],
		);
	});

	it("isn't held up by the same mark in somebody else's review", async () => {
		github.addPull();
		await post(PASS);
		const [posted] = github.reviews.get(12) ?? [];
		assert.ok(posted);
		github.reviews.set(12, [
			{ ...posted, user: { login: OUTSIDER } },
			{ ...posted, user: null },
		]);
		await post(PASS);

		assert.equal(github.writes.length, 2);
	});

	it("closes the findings of the reviews before, and no other comment", async () => {
		const pull = github.addPull();
		await post(CHANGES);
		github.comment(pull, "kim", "Zero is a price too.");
		await post(PASS, "2026-12-22T11:00:00Z");

		assert.deepEqual(
			pull.reviewThreads.nodes.map(({ id, isResolved }) => [id, isResolved]),
			[
				["thread-1", true],
				["talk", false],
			],
		);
	});

	it("is tried again when GitHub can't take it now", async () => {
		github.addPull();
		github.refusals = { "--method POST": { stderr: "gh: Bad Gateway (HTTP 502)" } };
		await assert.rejects(post(CHANGES), { message: "GitHub said: gh: Bad Gateway (HTTP 502)", retry: true });
		assert.equal(github.writes.length, 1);
	});

	it("is tried again when GitHub took it and doesn't show it", async () => {
		github.addPull();
		await assert.rejects(
			async () => {
				const { run } = github;
				Object.defineProperty(github, "run", {
					value: async (program: Parameters<typeof run>[0]) => {
						const ran = await run(program);
						return program.args.at(-1)?.startsWith(`${PLACE}?`) ? { ...ran, stdout: "[[]]" } : ran;
					},
				});
				await post(PASS);
			},
			{ message: "GitHub took the review of #12, but doesn't show it yet.", retry: true },
		);
	});
});
