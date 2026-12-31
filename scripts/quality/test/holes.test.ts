// Which known holes turn `npm run packages` red, and which are accepted for a few days.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { describe, it, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import type { Accepted } from "../accepted-holes.ts";
import { judged } from "../holes.ts";

const NOW = Date.parse("2026-12-30T23:59:59Z");
const NUMBER = "GHSA-2222-3333-4444";
const LINK = `https://github.com/advisories/${NUMBER}`;

/** What `npm audit --json` says of a hole in the package `name`. */
const hole = (name: string, severity = "moderate") => ({ name, url: LINK, severity });

/** Its answer: a package with these holes, and one that is only there because it uses that package. */
const answer = (...holes: readonly object[]) =>
	JSON.stringify({
		auditReportVersion: 2,
		vulnerabilities: holes.length === 0 ? {} : { "tea-glob": { via: holes }, "tea-shop": { via: ["tea-glob"] } },
	});

const entry = (until = "2027-01-03"): Accepted => ({
	advisory: NUMBER,
	package: "tea-glob",
	why: "Only our tests use it.",
	until,
});

const notAccepted = (name: string) => `${NUMBER} in ${name} isn't accepted: ${LINK}`;
const unneeded = `${NUMBER} in tea-glob is no longer needed: take it out of scripts/quality/accepted-holes.ts.`;

describe("a known hole", () => {
	it("is red when it isn't on the list, however mild, with its number, package and link", () => {
		for (const severity of ["info", "low", "critical"])
			assert.deepEqual(judged(answer(hole("tea-glob", severity)), [], NOW), {
				red: [notAccepted("tea-glob")],
				said: [],
			});
	});

	it("on the list passes and is said, with its day", () => {
		assert.deepEqual(judged(answer(hole("tea-glob")), [entry()], NOW), {
			red: [],
			said: [`${NUMBER} in tea-glob is accepted until 2027-01-03: Only our tests use it.`],
		});
	});

	it("counts once, and a package that only uses one with a hole counts not at all", () => {
		assert.deepEqual(judged(answer(hole("tea-glob"), hole("tea-glob", "low")), [], NOW).red, [
			notAccepted("tea-glob"),
		]);
	});

	it("counts through its day, and is red after it", () => {
		const found = answer(hole("tea-glob"));
		assert.deepEqual(judged(found, [entry("2026-12-30")], NOW).red, []);
		assert.deepEqual(judged(found, [entry("2026-12-30")], NOW + 1000), {
			red: [`${NUMBER} in tea-glob was accepted until 2026-12-30, and that day is over: ${LINK}`],
			said: [],
		});
	});

	it("is red with a day that is none", () => {
		assert.equal(judged(answer(hole("tea-glob")), [entry("2027-13-01")], NOW).red.length, 1);
	});

	it("may be accepted fourteen days ahead, and no further, whether it is there or not", () => {
		const tooFar = `${NUMBER} in tea-glob: 2027-01-14 is more than 14 days ahead.`;
		for (const found of [answer(hole("tea-glob")), answer()]) {
			assert.deepEqual(judged(found, [entry("2027-01-13")], NOW).red, []);
			assert.deepEqual(judged(found, [entry("2027-01-14")], NOW), { red: [tooFar], said: [] });
		}
	});

	it("that is gone leaves an entry that is only said, also one whose day is over", () => {
		for (const until of ["2027-01-03", "2026-01-01"])
			assert.deepEqual(judged(answer(), [entry(until)], NOW), { red: [], said: [unneeded] });
		assert.deepEqual(judged(answer(), [], NOW), { red: [], said: [] });
	});

	it("is only said where the change can't have brought it, unlisted or with its day over", () => {
		const over = `${NUMBER} in tea-glob was accepted until 2026-12-29, and that day is over: ${LINK}`;
		assert.deepEqual(judged(answer(hole("tea-glob")), [], NOW, false), { red: [], said: [notAccepted("tea-glob")] });
		assert.deepEqual(judged(answer(hole("tea-glob")), [entry("2026-12-29")], NOW, false), { red: [], said: [over] });
	});

	it("leaves the list itself judged, also where no change can have brought a hole", () => {
		assert.equal(judged(answer(), [entry("2027-01-14")], NOW, false).red.length, 1);
	});

	it("is another one in another package, though it has the same number", () => {
		assert.deepEqual(judged(answer(hole("coffee-glob")), [entry()], NOW), {
			red: [notAccepted("coffee-glob")],
			said: [unneeded],
		});
	});
});

it("an answer of npm that can't be read is red", () => {
	for (const unread of ["", "found 0 vulnerabilities", "{}", '{"auditReportVersion": 2}', '{"message": "no network"}'])
		assert.throws(() => judged(unread, [], NOW), /^Error: npm audit gave no answer that can be read/, unread);
	assert.throws(() => judged('{"auditReportVersion": 2, "vulner', [], NOW), SyntaxError);
});

describe("the command", () => {
	const temporary = (t: TestContext) => {
		const folder = mkdtempSync(join(tmpdir(), "factory-holes-"));
		t.after(() => rmSync(folder, { recursive: true, force: true }));
		return folder;
	};

	/**
	 * Runs it with an npm that answers `said` and ends with 1, as npm does where it found something; `null`: no npm.
	 * On GitHub the tests have an event and a base of their own, so only those in `more` count.
	 */
	const run = (t: TestContext, said: string | null, more: NodeJS.ProcessEnv = {}) => {
		const folder = temporary(t);
		if (said !== null) {
			const npm = '#!/bin/sh\n[ "$*" = "audit --json" ] && printf "%s" "$SAID"\nexit 1\n';
			writeFileSync(join(folder, "npm"), npm, { mode: 0o755 });
		}
		const path = more.PATH === undefined ? folder : `${folder}${delimiter}${more.PATH}`;
		const own = { GITHUB_EVENT_NAME: undefined, BASE: undefined, ...more };
		const env = { ...process.env, ...own, PATH: path, SAID: said ?? "" };
		const command = fileURLToPath(new URL("../holes.ts", import.meta.url));
		return spawnSync(process.execPath, [command], { env, encoding: "utf8" });
	};

	it("is green where npm names no hole", (t) => {
		assert.equal(run(t, answer()).status, 0);
	});

	it("is red for a hole that isn't on the list, and names it", (t) => {
		const { status, stderr } = run(t, answer(hole("tea-glob")));
		assert.equal(status, 1);
		assert.equal(stderr, `${notAccepted("tea-glob")}\n`);
	});

	it("is red where npm says nothing, or can't be asked", (t) => {
		for (const [said, why] of [
			["", /gave no answer that can be read/],
			[null, /ENOENT/],
		] as const) {
			const { status, stderr } = run(t, said);
			assert.equal(status, 1);
			assert.match(stderr, why);
		}
	});

	/**
	 * A repository where `changed` differs between the last commit and the one before, as a pull request's merge and its
	 * base do on GitHub; `null` in place of its text: it is deleted. Gives the environment of that pull request's run.
	 */
	const pullRequest = (t: TestContext, changed: string, text: string | null = "new\n") => {
		const folder = temporary(t);
		const env = {
			GIT_DIR: join(folder, ".git"),
			GIT_WORK_TREE: folder,
			GIT_AUTHOR_NAME: "a",
			GIT_AUTHOR_EMAIL: "a@b",
			GIT_COMMITTER_NAME: "a",
			GIT_COMMITTER_EMAIL: "a@b",
			GITHUB_EVENT_NAME: "pull_request",
			BASE: "HEAD^1",
			PATH: process.env.PATH,
		};
		const git = (...args: readonly string[]) => {
			const done = spawnSync("git", args, { cwd: folder, env: { ...process.env, ...env }, encoding: "utf8" });
			assert.equal(done.status, 0, done.stderr);
		};
		const commit = (name: string, content: string | null) => {
			const file = join(folder, name);
			mkdirSync(dirname(file), { recursive: true });
			if (content === null) rmSync(file);
			else writeFileSync(file, content);
			git("add", "--all");
			git("commit", "--quiet", "-m", name);
		};
		git("init", "--quiet");
		commit("package-lock.json", "{}\n");
		commit("scripts/quality/accepted-holes.ts", "old\n");
		commit(changed, text);
		return env;
	};

	const namedOnly =
		"This pull request leaves package-lock.json and scripts/quality/accepted-holes.ts as they are: no hole turns it red.";

	it("passes a pull request that leaves the lock file and the list, and still names the hole", (t) => {
		const { status, stdout, stderr } = run(t, answer(hole("tea-glob")), pullRequest(t, "README.md"));
		assert.equal(stderr, "");
		assert.equal(status, 0);
		assert.deepEqual(stdout.split("\n").slice(0, 2), [namedOnly, notAccepted("tea-glob")]);
	});

	it("is red for a pull request that changes the lock file or the list", (t) => {
		for (const [changed, text] of [
			["package-lock.json", "new\n"],
			["scripts/quality/accepted-holes.ts", "new\n"],
			["scripts/quality/accepted-holes.ts", null],
		] as const) {
			const { status, stderr } = run(t, answer(hole("tea-glob")), pullRequest(t, changed, text));
			assert.equal(status, 1, changed);
			assert.equal(stderr, `${notAccepted("tea-glob")}\n`);
		}
	});

	it("is red for a push, a scheduled run, a run by hand and one without an event", (t) => {
		const env = pullRequest(t, "README.md");
		for (const event of ["push", "schedule", "workflow_dispatch", undefined]) {
			const { status, stderr } = run(t, answer(hole("tea-glob")), { ...env, GITHUB_EVENT_NAME: event });
			assert.equal(status, 1, event);
			assert.equal(stderr, `${notAccepted("tea-glob")}\n`);
		}
	});

	it("is red for a pull request whose base can't be read, and says what git said", (t) => {
		const env = pullRequest(t, "README.md");
		const line = `${notAccepted("tea-glob")}\n`;
		for (const [unread, why] of [
			[{ BASE: undefined }, /^GHSA-/],
			[{ BASE: "" }, /^GHSA-/],
			[{ BASE: "no-such-commit" }, /no-such-commit/],
			[{ GIT_DIR: join(env.GIT_WORK_TREE, "nowhere") }, /not a git repository/],
			// No git to be found.
			[{ PATH: undefined }, /^GHSA-/],
		] as const) {
			const { status, stderr } = run(t, answer(hole("tea-glob")), { ...env, ...unread });
			assert.equal(status, 1, JSON.stringify(unread));
			assert.match(stderr, why);
			assert.ok(stderr.endsWith(line), stderr);
		}
	});
});
