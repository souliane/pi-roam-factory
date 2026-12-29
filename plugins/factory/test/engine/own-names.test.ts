// Two agents side by side share nothing, and what a session left running goes with its folder. Real programs, played docker.
import assert from "node:assert/strict";
import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it, type TestContext } from "node:test";
import { endWhatRuns, ownNames } from "../../engine/own-names.ts";
import { TOOK_TOO_LONG } from "../../engine/run.ts";
import { openOrigin } from "./played-git.ts";
import { Shop } from "./shop.ts";

/** A program that runs until it is ended. */
function start(test: TestContext, folder: string, env: Readonly<Record<string, string>>, script = ""): ChildProcess {
	const child = spawn("sh", ["-c", `${script} while :; do sleep 0.1; done`], {
		cwd: folder,
		env: { ...process.env, ...env },
	});
	test.after(() => child.kill("SIGKILL"));
	return child;
}

async function endOf(child: ChildProcess): Promise<string | null> {
	if (child.exitCode === null && child.signalCode === null) await once(child, "exit");
	return child.signalCode;
}

function isRunning({ exitCode, signalCode }: ChildProcess): boolean {
	return exitCode === null && signalCode === null;
}

describe("the names of a folder", () => {
	it("are always the same for it, and others for another one", () => {
		const names = ownNames("/srv/.factory-worktrees/acme/shop/review-12");
		assert.deepEqual(names, ownNames("/srv/.factory-worktrees/acme/shop/review-12"));
		const other = ownNames("/srv/.factory-worktrees/acme/shop/review-13");
		for (const key of ["FACTORY_NAME", "FACTORY_PORT", "FACTORY_DATABASE", "COMPOSE_PROJECT_NAME"] as const)
			assert.notEqual(names[key], other[key], key);
	});

	it("fit where they are used", () => {
		for (let i = 0; i < 200; i++) {
			const { FACTORY_NAME, FACTORY_PORT, FACTORY_DATABASE } = ownNames(`/srv/${i}`);
			assert.match(FACTORY_NAME, /^factory-[0-9a-f]{8}$/);
			assert.match(FACTORY_DATABASE, /^factory_[0-9a-f]{8}$/);
			assert.ok(Number(FACTORY_PORT) >= 20_000 && Number(FACTORY_PORT) <= 39_980);
		}
	});
});

it("a session's Node leaves nothing of the repository in Pi's own cache", (t) => {
	const cache = mkdtempSync(join(tmpdir(), "pi-cache-"));
	t.after(() => rmSync(cache, { recursive: true, force: true }));
	const script = join(cache, "..", `shop-${process.pid}.mjs`);
	writeFileSync(script, "export const shop = 1;");
	t.after(() => rmSync(script, { force: true }));
	// Node writes no such cache while its coverage is measured, and hands that on by itself where it isn't named.
	// And the shell of an agent has that cache switched off already.
	const inherited = {
		...process.env,
		NODE_V8_COVERAGE: undefined,
		NODE_COMPILE_CACHE: join(cache, "node"),
		NODE_DISABLE_COMPILE_CACHE: undefined,
	};

	const run = (env: NodeJS.ProcessEnv) => spawnSync(process.execPath, [script], { env });
	assert.equal(run({ ...inherited, ...ownNames("/srv/one") }).status, 0);
	assert.equal(existsSync(join(cache, "node")), false);
	run(inherited);
	assert.equal(existsSync(join(cache, "node")), true, "without it, Node writes there");
});

describe("what a session left running", () => {
	it("goes with its folder, and nothing else does", async (t) => {
		const shop = new Shop(t, { realGit: true });
		openOrigin(shop);
		const issue = shop.addIssue();
		const [session] = (await shop.tick("code")).actions;
		assert.ok(session?.type === "start");
		const { folder, env } = session;
		const server = start(t, folder, env);
		const elsewhere = start(t, "/", env);
		const person = start(t, folder, {});
		const longer = start(t, "/", { FACTORY_NAME: `${env.FACTORY_NAME}-2` });
		issue.open = false;
		await shop.tick("code");
		assert.ok(isRunning(server), "its session is only being stopped");

		await shop.tick("code");

		assert.equal(await endOf(server), "SIGTERM");
		assert.equal(await endOf(elsewhere), "SIGTERM");
		assert.ok(isRunning(person));
		assert.ok(isRunning(longer));
		assert.equal(existsSync(folder), false);
	});

	it("is ended the hard way when it doesn't listen", async (t) => {
		const shop = new Shop(t);
		const deaf = start(t, "/", ownNames("/srv/one"), "trap '' TERM; echo;");
		assert.ok(deaf.stdout);
		await once(deaf.stdout, "data");

		await endWhatRuns(shop.run, "/srv/one");

		assert.equal(await endOf(deaf), "SIGKILL");
	});

	it("are its containers and databases by their whole name", async (t) => {
		const shop = new Shop(t);
		shop.answerOutside = (line) => ({ code: 0, stdout: / ps | ls /.test(line) ? "abc\n" : "", stderr: "" });
		await endWhatRuns(shop.run, "/srv/one");

		t.assert.snapshot(shop.outside);
	});

	it("is said when it can't be removed", async (t) => {
		const shop = new Shop(t);
		shop.answerOutside = (line) =>
			line.startsWith("dropdb")
				? { code: 1, stdout: "", stderr: "ERROR: must be owner of database" }
				: { code: 0, stdout: "", stderr: "" };
		await assert.rejects(endWhatRuns(shop.run, "/srv/one"), { name: "Trouble", message: /must be owner/ });
	});

	it("is said when docker gives no answer, since nobody knows then what is left", async (t) => {
		const shop = new Shop(t);
		shop.answerOutside = (line) => ({ code: line.startsWith("docker") ? TOOK_TOO_LONG : 0, stdout: "", stderr: "" });
		await assert.rejects(endWhatRuns(shop.run, "/srv/one"), { name: "Trouble", message: /no answer in time/ });
	});

	it("is no trouble where there is no docker and no database server", async (t) => {
		const shop = new Shop(t);
		await assert.doesNotReject(endWhatRuns(shop.run, "/srv/one"));
		for (const stderr of [
			"could not connect to server",
			"Cannot connect to the Docker daemon at unix:///var/run/docker.sock. Is the docker daemon running?",
			"failed to connect to the docker API at unix:///var/run/docker.sock; check if the path is correct and if the daemon is running",
		]) {
			shop.answerOutside = () => ({ code: 1, stdout: "", stderr });
			await assert.doesNotReject(endWhatRuns(shop.run, "/srv/one"), stderr);
		}
	});
});
