// What the machine knows of its owner by itself, with made-up repositories and a home folder of the test's own.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it, type TestContext } from "node:test";
import { knownHere } from "../../engine/known-here.ts";
import type { RunProgram } from "../../engine/run.ts";
import { git } from "./played-git.ts";

const entry = (name: string, isPrivate: boolean) => ({
	full_name: name,
	html_url: `https://github.com/${name}`,
	private: isPrivate,
	archived: false,
	fork: false,
	permissions: { push: true },
});

type Machine = {
	readonly run: RunProgram;
	readonly folder: string;
	/** What every user of the machine can read of the programs that ran. */
	readonly seen: string[];
};

/** A machine whose person may write to these, with programs of its own for what it says of itself. */
function machine(test: TestContext, repositories: readonly object[], says: Readonly<Record<string, string>>): Machine {
	const home = mkdtempSync(join(tmpdir(), "factory-known-"));
	test.after(() => rmSync(home, { recursive: true, force: true }));
	for (const each of [".ssh", "bin", "clones/other"]) mkdirSync(join(home, each), { recursive: true });
	writeFileSync(
		join(home, ".ssh", "config"),
		"Host backup garden-box *\n\tHostName box.garden.example\nHost github.com\n",
	);
	writeFileSync(join(home, ".gitconfig"), `[user]\n\temail = ${says.email}\n`);
	for (const [name, text] of Object.entries({ id: says.user, uname: says.host, hostname: says.addresses }))
		writeFileSync(join(home, "bin", name), `#!/bin/sh\necho "${text}"\n`, { mode: 0o755 });

	const folder = join(home, "clones", "shop");
	mkdirSync(folder);
	writeFileSync(join(folder, "README.md"), "Made with well-known-3.\n");
	git(folder, "init", "--quiet");
	git(folder, "add", ".");
	git(folder, "commit", "--quiet", "-m", "Open the shop");
	git(folder, "update-ref", "refs/remotes/origin/main", "HEAD");
	git(join(home, "clones", "other"), "init", "--quiet");
	git(join(home, "clones", "other"), "remote", "add", "origin", "git@github.com:friends/read-only-9.git");

	const seen: string[] = [];
	const run: RunProgram = async ({ program, args, stdin }) => {
		seen.push([program, ...args].join(" "));
		if (program === "gh") return { code: 0, stdout: JSON.stringify([repositories]), stderr: "" };
		const env = { HOME: home, PATH: `${join(home, "bin")}:${process.env.PATH}`, GIT_CONFIG_NOSYSTEM: "1" };
		const { status, stdout, stderr } = spawnSync(program, args, { env, input: stdin, encoding: "utf8" });
		return { code: status ?? 127, stdout: stdout.replaceAll(home, "/home/dana"), stderr };
	};
	return { run, folder, seen };
}

const SHOP = { name: "acme/shop", defaultBranch: "main" };
const DANA = {
	user: "dana",
	host: "greenhouse-2",
	addresses: "192.168.1.7 203.0.113.9 172.17.0.1",
	email: "dana@acme.example",
};
const PLACES = ["Taxes", "Summer 2031", "acme/ledger-4", "well-known-3"];

it("refuses names that can mean nothing else, and tells a reader of plain words", async (t) => {
	const mine = [entry("acme/shop", false), entry("acme/tax-2026", true), entry("bakery/orders", true)];
	const { run, folder } = machine(t, mine, DANA);
	const { refused, told } = await knownHere(run, SHOP, folder, PLACES);

	// Beside the test's own there are the homes and the network of the machine it runs on.
	for (const name of [
		"acme/tax-2026",
		"tax-2026",
		"bakery/orders",
		"acme/ledger-4",
		"friends/read-only-9",
		"/home/dana",
		"greenhouse-2",
		"203.0.113.9",
		"dana@acme.example",
		"garden-box",
		"box.garden.example",
		"Summer 2031",
	])
		assert.ok(refused.includes(name), name);
	for (const name of ["bakery", "orders", "friends", "dana", "192.168.1.7", "172.17.0.1", "backup", "Taxes"])
		assert.ok(told.includes(name) && !refused.includes(name), name);
	assert.ok(!refused.includes("well-known-3") && told.includes("well-known-3"), "it stands in the shop already");
});

it("lets be what is public already, and what every machine has", async (t) => {
	const mine = [entry("acme/shop", false), entry("acme/dana", false), entry("acme/box", true)];
	const email = "42+dana@users.noreply.github.com";
	const { run, folder } = machine(t, mine, { ...DANA, email, addresses: "127.0.0.1" });
	const known = await knownHere(run, SHOP, folder, ["acme/shop"]);

	const all = [...known.refused, ...known.told];
	for (const name of ["acme", "shop", "acme/shop", "dana", "box", email, "127.0.0.1", "github.com"])
		assert.ok(!all.includes(name), name);
	assert.ok(all.includes("acme/box"));
});

it("says so when it couldn't look, instead of nothing", async (t) => {
	const { run, folder } = machine(t, [], DANA);
	const broken =
		(program: string): RunProgram =>
		async (asked) =>
			asked.program === program ? { code: 128, stdout: "user dana\n", stderr: "it broke" } : run(asked);
	for (const program of ["sh", "git"])
		await assert.rejects(knownHere(broken(program), SHOP, folder, PLACES), { name: "Trouble", retry: true });
});

it("puts no name on a command line, where every user of the machine could read it", async (t) => {
	const mine = ["acme/moonlight-books", "acme/well-known-3"].map((name) => ({
		full_name: name,
		html_url: "",
		private: true,
		archived: false,
		fork: false,
		permissions: { push: true },
	}));
	const { run, folder, seen } = machine(t, mine, DANA);
	const { refused } = await knownHere(run, SHOP, folder, ["harvest-2"]);

	assert.ok(refused.includes("moonlight-books") && refused.includes("harvest-2"));
	assert.equal(refused.includes("well-known-3"), false, "it stands in the public branch already");
	assert.doesNotMatch(seen.join("\n"), /moonlight|well-known|harvest|greenhouse/);
});
