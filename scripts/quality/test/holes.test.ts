// Which known holes turn `npm run packages` red, and which are accepted for a few days.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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
	/** Runs it with an npm that answers `said` and ends with 1, as npm does where it found something; `null`: no npm. */
	const run = (t: TestContext, said: string | null) => {
		const folder = mkdtempSync(join(tmpdir(), "factory-holes-"));
		t.after(() => rmSync(folder, { recursive: true, force: true }));
		if (said !== null) {
			const npm = '#!/bin/sh\n[ "$*" = "audit --json" ] && printf "%s" "$SAID"\nexit 1\n';
			writeFileSync(join(folder, "npm"), npm, { mode: 0o755 });
		}
		const env = { ...process.env, PATH: folder, SAID: said ?? "" };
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
});
