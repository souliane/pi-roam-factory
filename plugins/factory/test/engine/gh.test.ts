// Starting gh and git: what goes wrong is a sentence for a person, and says whether waiting may help.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { describe, it } from "node:test";
import { REFUSALS } from "../../../shared/test/rate-limit.ts";
import { Answer } from "../../engine/answer.ts";
import { askGraphql, askRest, askRestPages, clone, exists, git } from "../../engine/gh.ts";
import { NOT_STARTED, type Ran, type RunProgram, SAID_TOO_MUCH, TOOK_TOO_LONG } from "../../engine/run.ts";
import { ASKS_FOR_A_PAUSE } from "../../engine/trouble.ts";
import { openOrigin } from "./played-git.ts";
import { PlayedGitHub } from "./played-github.ts";

function saying(ran: Partial<Ran>): RunProgram {
	return async () => ({ code: 0, stdout: "", stderr: "", ...ran });
}

describe("a failure of gh", () => {
	const failures: Record<string, readonly [Partial<Ran>, string, boolean]> = {
		"signed out": [
			{ code: 4, stderr: "To get started with GitHub CLI, please run: gh auth login" },
			"Nobody is signed in to GitHub on this machine. Run “gh auth login” there.",
			false,
		],
		"a token that is no longer good": [
			{ code: 1, stderr: "gh: Bad credentials (HTTP 401)" },
			"Nobody is signed in to GitHub on this machine. Run “gh auth login” there.",
			false,
		],
		misspelt: [
			{ code: 1, stderr: "gh: Could not resolve to a Repository\n with the name 'acme/shop'.\n" },
			"GitHub said: gh: Could not resolve to a Repository with the name 'acme/shop'.",
			false,
		],
		"too many questions": [{ code: 1, stderr: "gh: API rate limit exceeded (HTTP 403)" }, ASKS_FOR_A_PAUSE, true],
		"not there": [{ code: 1, stderr: "gh: Not Found (HTTP 404)" }, "GitHub said: gh: Not Found (HTTP 404)", false],
		"long words, of which the end is kept": [
			{ code: 1, stderr: `gh: ${"word ".repeat(100)}(HTTP 404)` },
			`GitHub said: ${`${"word ".repeat(100)}(HTTP 404)`.slice(-300)}`,
			false,
		],
		"GitHub is down": [
			{ code: 1, stderr: "gh: Bad Gateway (HTTP 502)" },
			"GitHub said: gh: Bad Gateway (HTTP 502)",
			true,
		],
		"no words": [{ code: 3 }, "GitHub said: exit code 3", false],
		"no answer in time": [{ code: TOOK_TOO_LONG }, "gh did not answer within 40 seconds.", true],
		"not installed": [
			{ code: NOT_STARTED, stderr: "spawn gh ENOENT" },
			"The program “gh” is not installed on this machine.",
			false,
		],
		"a machine that is gone": [
			{ code: NOT_STARTED, stderr: "the connection was lost" },
			"gh could not be started: the connection was lost",
			true,
		],
		"too long an answer": [{ code: SAID_TOO_MUCH }, "gh said more than can be read.", false],
		"half an answer": [{ stdout: '{"data":' }, "GitHub's answer is not JSON.", true],
		// gh ends with 1 when the answer has errors, also beside data.
		"a partial answer": [
			{ code: 1, stdout: '{"data":{"repository":null},"errors":[{}]}', stderr: "gh: Something went wrong" },
			"GitHub said: gh: Something went wrong",
			false,
		],
	};
	for (const [name, [ran, message, retry]] of Object.entries(failures))
		it(name, async () => {
			await assert.rejects(askRest(saying(ran), "user"), { name: "Trouble", message, retry });
			await assert.rejects(askGraphql(saying(ran), "query", {}), { name: "Trouble", message, retry });
		});
});

it("GitHub's refusal for having been asked too much is one sentence, however long its own words are", async () => {
	for (const stderr of REFUSALS)
		await assert.rejects(askRest(saying({ code: 1, stderr }), "user"), { message: ASKS_FOR_A_PAUSE, retry: true });
});

it("git's words on the same are its own, and tried again", async () => {
	const stderr = "fatal: unable to access 'https://github.com/acme/shop/': The requested URL returned error: 429";
	const said = { message: `git said: ${stderr}`, retry: true };
	await assert.rejects(git(saying({ code: 128, stderr }), "/srv/shop", "fetch"), said);
});

it("the pages of an answer are one list, and a page that is no list is an error", async () => {
	const pages = await askRestPages(saying({ stdout: "[[1,2],[3]]" }), "user/repos");
	assert.deepEqual(
		pages.map((entry) => entry.number),
		[1, 2, 3],
	);
	await assert.rejects(askRestPages(saying({ stdout: '[{"message":"no"}]' }), "user/repos"), {
		message: "GitHub's answer[0] is not what the factory expects (a list).",
	});
});

describe("an answer", () => {
	const answer = new Answer({ title: "Add", number: 7, open: true, nodes: [{ id: "a" }], author: null });

	it("gives what is there", () => {
		assert.equal(answer.at("title").text, "Add");
		assert.equal(answer.at("number").number, 7);
		assert.equal(answer.at("open").flag, true);
		assert.equal(answer.at("nodes").list[0]?.at("id").text, "a");
		assert.equal(answer.at("author").maybe, null);
	});

	it("is an error where something is missing or of another kind", () => {
		const wrong: readonly (readonly [() => unknown, string])[] = [
			[() => answer.at("body"), "GitHub's answer has no “body”."],
			[() => answer.at("toString"), "GitHub's answer has no “toString”."],
			[() => answer.at("author", "login"), "GitHub's answer.author has no “login”."],
			[() => answer.at("nodes").list[0]?.at("line"), "GitHub's answer.nodes[0] has no “line”."],
			[() => answer.at("number").text, "GitHub's answer.number is not what the factory expects (text)."],
			[() => answer.at("open").number, "GitHub's answer.open is not what the factory expects (a whole number)."],
			[() => answer.at("title").flag, "GitHub's answer.title is not what the factory expects (true or false)."],
			[
				() => answer.at("title").oneOf({ Remove: 1 }),
				"GitHub's answer.title is “Add”, which this version of the factory does not know.",
			],
		];
		for (const [read, message] of wrong) assert.throws(read, { name: "Trouble", message });
	});
});

describe("a clone", () => {
	it("stands whole at its folder, whose parent is made too", async (t) => {
		const github = new PlayedGitHub();
		t.after(() => github.remove());
		openOrigin(github);
		const folder = `${github.folder}/clones/shop`;

		await clone(github.run, "acme/shop", folder);

		assert.equal(existsSync(`${folder}/README.md`), true);
		assert.deepEqual(readdirSync(`${github.folder}/clones`), ["shop"]);
	});

	it("that fails leaves nothing behind", async (t) => {
		const github = new PlayedGitHub();
		t.after(() => github.remove());
		const folder = `${github.folder}/clones/shop`;

		await assert.rejects(clone(github.run, "acme/shop", folder), { name: "Trouble" });

		assert.deepEqual(readdirSync(`${github.folder}/clones`), []);
	});

	it("never goes over or into a folder that has come meanwhile", async (t) => {
		const github = new PlayedGitHub();
		t.after(() => github.remove());
		openOrigin(github);
		const folder = `${github.folder}/clones/shop`;
		mkdirSync(`${folder}/work`, { recursive: true });

		await assert.rejects(clone(github.run, "acme/shop", folder), { name: "Trouble" });

		assert.deepEqual(readdirSync(folder), ["work"]);
	});
});

it("a folder that can't be looked for is an error, not a missing one", async () => {
	assert.equal(await exists(saying({ code: 1 }), "/srv/shop"), false);
	await assert.rejects(exists(saying({ code: TOOK_TOO_LONG }), "/srv/shop"), { retry: true });
});
