// The AI allowance as a file tells it: the newest word about each sign-in's fullest window, and what can't
// be read said as that.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context, type EpochMs } from "@earendil-works/pi-roam/v1";
import { NodeExecutionEnv } from "@earendil-works/pi-roam/v1/server";
import { allowanceIn, readAllowance } from "../allowance.ts";

const NOW = Date.parse("2026-12-22T12:00:00Z") as EpochMs;
const at = (day: number, hour: number) => Date.UTC(2026, 11, day, hour) / 1000;
const window = (utilization: number, reset: number) => ({ utilization, reset, status: "allowed" });

const LOGINS = [
	{
		label: "ada",
		disabled: false,
		models: {
			small: { observed_at: "2026-12-22T05:00:00Z", seven_day: window(0.54, at(28, 9)) },
			large: {
				observed_at: "2026-12-22T11:59:00.123456789+00:00",
				seven_day: window(0.82, at(28, 9)),
				five_hour: window(0.3, at(22, 15)),
			},
		},
	},
	{
		label: "shop",
		models: {
			small: { observed_at: "2026-12-22T05:00:00Z", seven_day: window(0, at(29, 2)) },
			large: { observed_at: "2026-12-21T11:00:00Z", seven_day: window(0.96, at(22, 2)) },
		},
	},
	{
		label: "begun anew",
		models: { large: { observed_at: "2026-12-20T11:00:00Z", seven_day: window(0.96, at(22, 2)) } },
	},
	{
		label: "over the top",
		models: { large: { observed_at: "2026-12-22T11:00:00Z", seven_day: window(1.2, at(25, 2)) } },
	},
	{
		label: "switched off",
		disabled: true,
		models: { large: { observed_at: "2026-12-22T11:00:00Z", seven_day: window(0, at(25, 2)) } },
	},
	{ label: "never used", models: {} },
	{ models: { large: { observed_at: "2026-12-22T11:00:00Z", seven_day: window(0, at(25, 2)) } } },
	{ label: "without a window", models: { large: { observed_at: "2026-12-22T11:00:00Z", seven_day: null } } },
	null,
];
const TEXT = JSON.stringify({ generated_at: "2026-12-22T11:58:00Z", logins: LOGINS, key: "never passed on" });

describe("what is told", () => {
	it("is, for each sign-in that was used, what is left in its fullest window", (t) => {
		t.assert.snapshot(allowanceIn(TEXT, NOW));
	});

	it("leaves out a window whose time is a mistake, and keeps the other", () => {
		const observed_at = "2026-12-22T11:00:00Z";
		for (const reset of ["1e13", "1e18", "1e999", "-1e18", "0"]) {
			const models = `{"large":{"observed_at":"${observed_at}","five_hour":{"utilization":0.9,"reset":${reset}},`;
			const other = `"seven_day":{"utilization":0.5,"reset":${at(25, 2)}}}}`;
			const text = `{"generated_at":"${observed_at}","logins":[{"label":"ada","models":${models}${other}}]}`;
			const [login] = allowanceIn(text, NOW).logins;
			assert.deepEqual([login!.left, login!.backAt], [0.5, at(25, 2) * 1000], reset);
		}
	});

	it("isn't in the form", () => {
		for (const text of ["", "<html>", "[]", "null", '{"logins":[]}', '{"generated_at":"soon","logins":[]}'])
			assert.deepEqual(allowanceIn(text, NOW), { at: null, problem: "form", logins: [] }, text);
	});
});

describe("the file in Pi's folder", () => {
	let folder: string;
	beforeEach(() => {
		folder = mkdtempSync(join(tmpdir(), "status-allowance-"));
		mkdirSync(join(folder, "allowance"));
	});
	afterEach(() => rmSync(folder, { recursive: true, force: true }));

	const file = () => join(folder, "allowance", "usage.json");
	const read = () =>
		readAllowance({ env: new NodeExecutionEnv({ cwd: "/" }), uploads: join(folder, "uploads") }, NOW, context);

	it("is read, also where a link leads to it", async () => {
		assert.equal(await read(), null);
		writeFileSync(join(folder, "elsewhere.json"), TEXT);
		symlinkSync(join(folder, "elsewhere.json"), file());
		assert.deepEqual(await read(), allowanceIn(TEXT, NOW));
	});

	it("says what is wrong with it", async () => {
		writeFileSync(file(), "<html>");
		assert.equal((await read())?.problem, "form");
		writeFileSync(file(), TEXT + " ".repeat(300_000));
		assert.equal((await read())?.problem, "form");
	});

	it("is nothing that never ends", async () => {
		for (const make of [
			() => mkdirSync(file()),
			() => symlinkSync("/dev/zero", file()),
			() => execFileSync("mkfifo", [file()]),
		]) {
			make();
			assert.equal((await read())?.problem, "away");
			rmSync(file(), { recursive: true });
		}
	});
});
