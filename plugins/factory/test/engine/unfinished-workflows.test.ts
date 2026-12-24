// GitHub's sum of a commit's checks counts only the checks there are already, so the commit's workflows count too.
import assert from "node:assert/strict";
import { describe, it, type TestContext } from "node:test";
import { readOpenPulls, readRepository } from "../../engine/github.ts";
import { People } from "../../engine/people.ts";
import { commitWith, type PlayedCommit, type PlayedSuites, QUEUED, suites } from "./played-checks.ts";
import { PlayedGitHub } from "./played-github.ts";

/** What is read of a pull request's commit and of the default branch's, with this sum and these suites each. */
async function read(test: TestContext, state: string | null, change: Partial<PlayedCommit>) {
	const github = new PlayedGitHub();
	test.after(() => github.remove());
	const pull = github.addPull();
	const commit = { ...commitWith(pull.headRefOid, state), ...change };
	pull.commits = { nodes: [{ commit }] };
	github.repository.defaultBranchRef = { name: "main", target: commit };

	const repository = await readRepository(github.run, "acme/shop");
	const [found] = await readOpenPulls(github.run, repository, "factory", new People(github.run, "acme/shop"));
	return [found?.checks, repository.newest.checks];
}

const beside = (test: TestContext, state: string | null, checkSuites: PlayedSuites | null) =>
	read(test, state, { checkSuites });

const SUMS = [
	[null, "none", "running"],
	["SUCCESS", "green", "running"],
	["FAILURE", "red", "red"],
] as const;

describe("the checks of a commit, of a pull request and of the default branch", () => {
	for (const [state, alone, unfinished] of SUMS) {
		it(`with the sum ${state} and a queued workflow are ${unfinished}`, async (t) => {
			assert.deepEqual(await beside(t, state, suites(QUEUED)), [unfinished, unfinished]);
		});

		it(`with the sum ${state} and a workflow that is done are ${alone}`, async (t) => {
			const done = { ...QUEUED, status: "COMPLETED" };
			assert.deepEqual(await beside(t, state, suites(done)), [alone, alone]);
		});

		it(`with the sum ${state} don't wait for a suite of another app, which may stay queued`, async (t) => {
			const other = { status: "QUEUED", workflowRun: null };
			assert.deepEqual(await beside(t, state, suites(other)), [alone, alone]);
		});

		it(`with the sum ${state} and more than a page of suites are ${unfinished}`, async (t) => {
			const more = { ...suites(), pageInfo: { hasNextPage: true } };
			assert.deepEqual(await beside(t, state, more), [unfinished, unfinished]);
		});

		it(`with the sum ${state} and suites GitHub leaves out are ${unfinished}`, async (t) => {
			assert.deepEqual(await beside(t, state, null), [unfinished, unfinished]);
			assert.deepEqual(await beside(t, state, suites(null)), [unfinished, unfinished]);
		});
	}

	it("wait for a workflow that waits for a person's release", async (t) => {
		const waiting = { ...QUEUED, status: "WAITING" };
		assert.deepEqual(await beside(t, "SUCCESS", suites(waiting)), ["running", "running"]);
	});

	it("are never read where GitHub sends no word of the suites", async (t) => {
		await assert.rejects(read(t, "SUCCESS", { checkSuites: undefined }), /has no “checkSuites”/);
	});
});
