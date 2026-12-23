// The AI allowance as a file or an address tells it: the newest word about each sign-in's fullest window, and what can't
// be read said as that.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context, type EpochMs, type FolderPath } from "@earendil-works/pi-roam/v1";
import { NodeExecutionEnv } from "@earendil-works/pi-roam/v1/server";
import { allowanceIn, readAllowance } from "../allowance.ts";
import { namesAPlace } from "../place-name.ts";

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

describe("the place", () => {
	let folder: string;
	before(() => {
		folder = mkdtempSync(join(tmpdir(), "factory-allowance-"));
		writeFileSync(join(folder, "usage.json"), TEXT);
		writeFileSync(join(folder, "long.json"), TEXT + " ".repeat(300_000));
	});
	after(() => rmSync(folder, { recursive: true, force: true }));

	const read = (from: string) =>
		readAllowance(
			{
				env: new NodeExecutionEnv({ cwd: "/" }),
				home: folder as FolderPath,
				fetch: (input, init) => fetch(input, init),
			},
			from,
			NOW,
			context,
		);
	const problem = async (from: string) => (await read(from)).problem;

	it("is a file on the machine", async () => {
		assert.deepEqual(await read(join(folder, "usage.json")), allowanceIn(TEXT, NOW));
		assert.deepEqual(await read("~/usage.json"), allowanceIn(TEXT, NOW));
		assert.equal(await problem("~/none.json"), "missing");
		assert.equal(await problem("~/long.json"), "form");
		assert.equal(await problem(folder), "away");
	});

	it("may be a link to a file, and nothing that never ends", async () => {
		symlinkSync(join(folder, "usage.json"), join(folder, "link.json"));
		assert.deepEqual(await read("~/link.json"), allowanceIn(TEXT, NOW));
		symlinkSync(join(folder, "long.json"), join(folder, "long-link.json"));
		assert.equal(await problem("~/long-link.json"), "form");
		symlinkSync("/dev/zero", join(folder, "zero.json"));
		assert.equal(await problem("~/zero.json"), "away");
		execFileSync("mkfifo", [join(folder, "pipe.json")]);
		assert.equal(await problem("~/pipe.json"), "away");
	});

	it("is a web address", async () => {
		const answers: Readonly<Record<string, (response: ServerResponse) => unknown>> = {
			"/usage": (response) => response.end(TEXT),
			"/long": (response) => response.end(TEXT + " ".repeat(300_000)),
			"/elsewhere": (response) => response.writeHead(302, { location: "/usage" }).end(),
			"/none": (response) => response.writeHead(404).end(),
			"/broken": (response) => response.writeHead(500).end("a secret in an error"),
		};
		const server = createServer((request, response) => answers[request.url ?? ""]?.(response));
		await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
		const { port } = server.address() as AddressInfo;
		const from = (path: string) => `http://127.0.0.1:${port}${path}`;
		try {
			assert.deepEqual(await read(from("/usage")), allowanceIn(TEXT, NOW));
			assert.equal(await problem(from("/long")), "form");
			assert.equal(await problem(from("/elsewhere")), "away");
			assert.equal(await problem(from("/none")), "missing");
			assert.deepEqual(await read(from("/broken")), { at: null, problem: "away", logins: [] });
		} finally {
			server.closeAllConnections();
			await new Promise((resolve) => server.close(resolve));
		}
		assert.equal(await problem(from("/usage")), "away");
	});

	it("is named by an address or a full path", () => {
		for (const text of [
			"",
			"https://acme.example/usage",
			"http://10.0.0.1:80/u.json",
			"/srv/usage.json",
			"~/usage.json",
		])
			assert.ok(namesAPlace(text), text);
		for (const text of ["usage.json", "ftp://acme.example/u", "https://", "http://a b", "~", "/", "~ada/usage.json"])
			assert.ok(!namesAPlace(text), text);
	});
});
