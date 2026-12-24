// What failed checks printed, for a repair in a public repository, whose session is signed in to nothing.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { logsOf } from "../../engine/check-logs.ts";
import type { Ran, RunProgram } from "../../engine/run.ts";
import { git, openOrigin, pushBranch } from "./played-git.ts";
import { asGhGivesIt } from "./played-log.ts";
import { Shop, startOf } from "./shop.ts";

const job = (name: string, id: number) => `${name} https://github.com/acme/shop/actions/runs/5/job/${id}`;
const refused = (stderr: string): Ran => ({ code: 1, stdout: "", stderr });

/** gh with these logs or refusals for the jobs, and what it was asked. `isOld`: it doesn't know the word for colours. */
function logs(answers: Readonly<Record<number, string | Ran>>, isOld = false) {
	const asked: string[] = [];
	const run: RunProgram = async ({ args }) => {
		asked.push(args.slice(1).join(" "));
		if (isOld && args.includes("--allow-escape-sequences")) return refused("unknown flag: --allow-escape-sequences");
		const answer = answers[Number(/jobs\/(\d+)\/logs/.exec(args.at(-1) ?? "")?.[1])];
		if (typeof answer === "string")
			return isOld ? { code: 0, stdout: answer, stderr: "" } : asGhGivesIt(answer, args);
		return answer ?? refused("gh: Not Found (HTTP 404)");
	};
	return { run, asked };
}

const PRINTED = [
	"\uFEFF2026-12-23T10:00:00.1234567Z \u001b[36;1mRun npm test\u001b[0m",
	"2026-12-23T10:00:01.1234567Z ##[error]\u001b[31m1 test failed\u001b[0m",
	"2026-12-23T10:00:02.1234567Z Post job cleanup.",
].join("\r\n");

describe("the logs of failed checks", () => {
	for (const isOld of [false, true])
		it(`are there whole, without colours and times, from ${isOld ? "an older" : "a newer"} gh`, async () => {
			const { run, asked } = logs({ 7: PRINTED }, isOld);
			const said = await logsOf(run, "acme/shop", [job("test", 7)]);
			assert.equal(said, `=== ${job("test", 7)}\nRun npm test\n##[error]1 test failed\nPost job cleanup.\n`);
			assert.equal(asked.length, isOld ? 2 : 1);
		});

	it("say of each check without a log why there is none, so that nobody looks for it", async () => {
		const away = refused("gh: Server Error (HTTP 502)");
		const { run, asked } = logs({ 7: PRINTED, 9: away });
		const checks = ["preview https://ci.example/1", job("old", 8), job("away", 9), job("test", 7)];
		const said = await logsOf(run, "acme/shop", checks);
		assert.match(said, /[=]== preview .*\n\(No log here: it isn't a job of GitHub's own/);
		assert.match(said, /[=]== old .*\n\(Its log can't be had: GitHub said: .*HTTP 404/);
		assert.match(said, /[=]== away .*\n\(Its log can't be had: GitHub said: .*HTTP 502/);
		assert.match(said, /##\[error\]1 test failed\nPost job cleanup\.\n$/);
		assert.equal(asked.length, 3);
	});

	it("keep a line that matters far before the end, are the end of a huge one, and at most five", async () => {
		const more = Array.from({ length: 700 }, (_, line) => `line ${line}`).join("\n");
		const said = await logsOf(logs({ 7: `FAILED house rule 7\n${more}` }).run, "acme/shop", [job("test", 7)]);
		assert.match(said, /\nFAILED house rule 7\nline 0\n/);
		const huge = await logsOf(logs({ 7: `${"x".repeat(5_000_000)}\nthe end` }).run, "acme/shop", [job("test", 7)]);
		assert.ok(huge.length < 4_100_000 && huge.endsWith("\nthe end\n"));

		const { run, asked } = logs({});
		const many = Array.from({ length: 7 }, (_, each) => job("test", each));
		assert.equal((await logsOf(run, "acme/shop", many)).match(/Left out: too many/g)?.length, 2);
		assert.equal(asked.length, 5);
	});
});

it("a repair in a public repository finds them in a file of git's own folder, and is told that the factory sends its commit", async (t) => {
	const shop = new Shop(t, { realGit: true });
	shop.repository.isPrivate = false;
	const work = openOrigin(shop);
	const pull = shop.addPull({ headRefOid: pushBranch(work, "factory/7-add-a-gift-card", "one") });
	shop.setChecks(pull, "FAILURE");
	const [check] = pull.commits.nodes[0]!.commit.statusCheckRollup!.contexts.nodes;
	Object.assign(check!, { detailsUrl: job("", 7).trim() });
	shop.rest["actions/jobs/7/logs"] = "##[error]\u001b[31m1 test failed\u001b[0m";

	const { folder, facts } = startOf(await shop.tick("ship"));

	assert.equal(facts.sent_by_factory, true);
	assert.match(readFileSync(String(facts.check_logs), "utf8"), /##\[error\]1 test failed/);
	assert.equal(git(folder, "status", "--porcelain"), "");
});
