// The repository's own setup and teardown of a session's folder, with real git and real programs.
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { isClean } from "../../engine/gh.ts";
import { ownNames } from "../../engine/own-names.ts";
import { setUp, tearDown } from "../../engine/provision.ts";
import { type Program, TOOK_TOO_LONG } from "../../engine/run.ts";
import { git, openOrigin } from "./played-git.ts";
import { PlayedGitHub } from "./played-github.ts";

let github: PlayedGitHub;
/** Two folders of sessions, side by side. */
let one: string;
let two: string;
/** Where a colleague works. */
let work: string;
beforeEach(() => {
	github = new PlayedGitHub();
	work = openOrigin(github);
	git(github.folder, "clone", "--quiet", github.origin, github.clone);
	git(github.clone, "config", "extensions.worktreeConfig", "true");
	[one, two] = ["one", "two"].map((name) => {
		const folder = join(github.folder, "sessions", name);
		git(github.clone, "worktree", "add", "--quiet", "-b", name, folder);
		return folder;
	}) as [string, string];
});
afterEach(() => github.remove());

/** Writes `.factory/<name>` into `folder`. */
function bring(folder: string, name: "setup" | "teardown", lines: string, mode = 0o755): void {
	mkdirSync(join(folder, ".factory"), { recursive: true });
	const path = join(folder, ".factory", name);
	writeFileSync(path, `#!/bin/sh\n${lines}\n`);
	chmodSync(path, mode);
}

function commitAndPush(message: string): void {
	git(work, "add", ".");
	git(work, "commit", "--quiet", "-m", message);
	git(work, "push", "--quiet", "origin", "HEAD:main");
}

const read = (folder: string, name: string) => readFileSync(join(folder, name), "utf8");

describe("a setup", () => {
	it("is none where the repository brings none", async () => {
		assert.deepEqual(await setUp(github.run, one), { kind: "none" });
		assert.equal(await tearDown(github.run, one), null);
	});

	it("runs in its folder with the folder's own names, and says what the session's shell needs", async () => {
		const lines = [
			'pwd > where; echo "$FACTORY_NAME $FACTORY_PORT $FACTORY_DATABASE" > names; echo "Ready."',
			'printf "%s\\n" "DATABASE_URL=postgres://127.0.0.1:$FACTORY_PORT/x?a=b c" "export DEBUG=1" "no line" "FACTORY_NAME=x" >> "$FACTORY_ENV"',
		].join("\n");
		for (const folder of [one, two]) {
			bring(folder, "setup", lines);
			const done = await setUp(github.run, folder);

			assert.ok(done.kind === "ready");
			const { FACTORY_NAME: name, FACTORY_PORT: port, FACTORY_DATABASE: database } = ownNames(folder);
			assert.equal(read(folder, "where").trim(), folder);
			assert.equal(read(folder, "names").trim(), `${name} ${port} ${database}`);
			assert.deepEqual(done.set, { DATABASE_URL: `postgres://127.0.0.1:${port}/x?a=b c`, DEBUG: "1" });
			assert.equal(readFileSync(done.log, "utf8"), "Ready.\n");
		}
		assert.notEqual(read(one, "names"), read(two, "names"));
		assert.equal(git(one, "status", "--porcelain", "--", "factory-setup.log"), "");
	});

	it("runs before every session, so that what ended since is there again", async () => {
		bring(one, "setup", 'echo run >> runs; echo "A=1" >> "$FACTORY_ENV"');
		bring(one, "teardown", "echo undone >> runs");
		await setUp(github.run, one);
		const again = await setUp(github.run, one);
		assert.ok(again.kind === "ready");
		assert.deepEqual(again.set, { A: "1" });
		assert.equal(read(one, "runs"), "run\nrun\n");
	});

	it("is undone first when it changed, or can't run twice", async () => {
		bring(one, "setup", "echo run >> runs; mkdir data");
		bring(one, "teardown", "echo undone >> runs; rmdir data");
		await setUp(github.run, one);
		assert.equal((await setUp(github.run, one)).kind, "ready");
		assert.equal(read(one, "runs"), "run\nrun\nundone\nrun\n");

		bring(one, "setup", "echo other >> runs; mkdir data");
		assert.equal((await setUp(github.run, one)).kind, "ready");
		assert.equal(read(one, "runs"), "run\nrun\nundone\nrun\nundone\nother\n");
	});

	it("sees nothing of what the server that starts it has in its environment", async (t) => {
		const { DOCKER_HOST: docker, XDG_RUNTIME_DIR: runtime } = process.env;
		Object.assign(process.env, { PI_KEY_OF_THE_SERVER: "secret", DOCKER_HOST: "unix:///x" });
		delete process.env.XDG_RUNTIME_DIR;
		t.after(() => {
			delete process.env.PI_KEY_OF_THE_SERVER;
			delete process.env.DOCKER_HOST;
			if (docker !== undefined) process.env.DOCKER_HOST = docker;
			if (runtime !== undefined) process.env.XDG_RUNTIME_DIR = runtime;
		});
		bring(one, "setup", "env | cut -d= -f1 | sort > setup-env");
		bring(one, "teardown", "env | cut -d= -f1 | sort > teardown-env");
		await setUp(github.run, one);
		await tearDown(github.run, one);
		const shells = ["PWD", "OLDPWD", "SHLVL", "_"];
		const own = ["DOCKER_HOST", "FACTORY_ENV", "HOME", "LANG", "LOGNAME", "PATH", "SHELL", "TMPDIR", "USER"];
		for (const file of ["setup-env", "teardown-env"]) {
			const names = read(one, file).trim().split("\n");
			assert.deepEqual(
				names.filter((name) => !shells.includes(name)).sort((a, b) => a.localeCompare(b)),
				[...own, ...Object.keys(ownNames(one))].sort((a, b) => a.localeCompare(b)),
			);
		}
	});

	it("leaves a server running that it started", async () => {
		bring(one, "setup", "sleep 60 & echo $! > server");
		const began = Date.now();
		assert.equal((await setUp(github.run, one)).kind, "ready");
		assert.ok(Date.now() - began < 20_000, "it waited for the server");
		assert.ok(existsSync(`/proc/${read(one, "server").trim()}`));

		assert.equal(await tearDown(github.run, one), null);
		assert.equal(existsSync(`/proc/${read(one, "server").trim()}`), false);
	});
});

it("a folder isn't clean while a submodule of it holds something unsaved, whatever a person set", async () => {
	git(work, "-c", "protocol.file.allow=always", "submodule", "--quiet", "add", github.origin, "part");
	git(work, "config", "--file", ".gitmodules", "submodule.part.ignore", "all");
	git(work, "add", ".");
	git(work, "commit", "--quiet", "-m", "A part");
	git(work, "config", "submodule.part.ignore", "all");
	assert.equal(await isClean(github.run, work), true);
	writeFileSync(join(work, "part", "README.md"), "half done\n");
	assert.equal(git(work, "status", "--porcelain"), "", "git keeps quiet about it");
	assert.equal(await isClean(github.run, work), false);
});

describe("a setup that fails", () => {
	it("says how, with its last words, and is undone, so that it can run again", async () => {
		bring(one, "setup", 'echo "A=1" >> "$FACTORY_ENV"; echo "PostgreSQL isn\'t here." >&2; exit 3');
		bring(one, "teardown", "echo $A >> undone");
		const failed = await setUp(github.run, one);

		assert.ok(failed.kind === "failed");
		assert.equal(failed.why, ".factory/setup ended with code 3.\n\nPostgreSQL isn't here.");
		assert.equal(failed.cause, "PostgreSQL isn't here.");
		assert.equal(failed.base, git(one, "rev-parse", "refs/remotes/origin/HEAD").trim());
		assert.equal(read(one, "undone"), "1\n");
		await setUp(github.run, one);
		assert.equal(read(one, "undone"), "1\n1\n");
	});

	it("names as its cause the last line somebody can read", async () => {
		for (const [lines, cause] of [
			["echo first; printf '\\033[31mNo room.\\033[0m\\n\\n---\\n'; exit 1", "No room."],
			["exit 4", ".factory/setup ended with code 4."],
		] as const) {
			bring(one, "setup", lines);
			const failed = await setUp(github.run, one);
			assert.ok(failed.kind === "failed");
			assert.equal(failed.cause, cause);
		}
	});

	it("takes what was repaired on the default branch into a folder nobody worked in, before each try", async () => {
		writeFileSync(join(work, "gate.sh"), "exit 1\n");
		writeFileSync(join(work, "lock"), "old\n");
		bring(work, "setup", "echo try >> ../tries; echo half > lock; echo half > new; sh gate.sh");
		commitAndPush("Bring a setup");
		git(github.clone, "fetch", "--quiet", "origin");
		for (const folder of [one, two]) git(folder, "merge", "--ff-only", "--quiet", "refs/remotes/origin/HEAD");
		git(two, "commit", "--quiet", "--allow-empty", "-m", "Work of its own");
		assert.equal((await setUp(github.run, one)).kind, "failed");
		assert.equal(git(one, "status", "--porcelain"), "", "what the failed one changed is gone");

		// Not the program itself is repaired but what it calls, and what it had changed is changed there too.
		writeFileSync(join(work, "gate.sh"), "exit 0\n");
		writeFileSync(join(work, "lock"), "newer\n");
		commitAndPush("Repair the gate");
		const again = await setUp(github.run, one);
		assert.equal(again.kind, "ready");
		assert.equal(read(join(one, ".."), "tries"), "try\ntry\n", "the broken one didn't run again");

		const kept = git(two, "rev-parse", "HEAD");
		assert.equal((await setUp(github.run, two)).kind, "failed");
		assert.equal(git(two, "rev-parse", "HEAD"), kept, "a branch with work stays as it is");
	});

	for (const setting of ["normal", "no"])
		it(`keeps what a session left in the folder without a commit, with status.showUntrackedFiles=${setting}`, async () => {
			git(github.clone, "config", "status.showUntrackedFiles", setting);
			bring(work, "setup", "exit 1");
			commitAndPush("Bring a setup");
			git(one, "fetch", "--quiet", "origin");
			git(one, "merge", "--ff-only", "--quiet", "refs/remotes/origin/HEAD");
			mkdirSync(join(one, "new"));
			for (const file of ["half.py", "new/other.py"]) writeFileSync(join(one, file), "half done\n");
			assert.equal((await setUp(github.run, one)).kind, "failed");
			for (const file of ["half.py", "new/other.py"]) assert.equal(read(one, file), "half done\n");
		});

	it("leaves a branch where it is that is on GitHub, also without a commit of its own", async () => {
		bring(work, "setup", "true");
		commitAndPush("Bring a setup");
		git(work, "push", "--quiet", "origin", "HEAD:release/1.2");
		const cut = git(work, "rev-parse", "HEAD");
		writeFileSync(join(work, "later.py"), "not for 1.2\n");
		commitAndPush("Not for this release");
		git(github.clone, "fetch", "--quiet", "origin");
		git(one, "checkout", "--quiet", "-b", "release/1.2", "origin/release/1.2");

		assert.equal((await setUp(github.run, one)).kind, "ready");
		assert.equal(git(one, "rev-parse", "HEAD"), cut);
	});

	it("tells what to do when it isn't executable", async () => {
		bring(one, "setup", "true", 0o644);
		const failed = await setUp(github.run, one);
		assert.ok(failed.kind === "failed");
		assert.match(failed.why, /git update-index --chmod=\+x \.factory\/setup/);
	});

	it("is told all the same while GitHub is away and the clone doesn't know its default branch", async () => {
		bring(one, "setup", "exit 1");
		git(one, "symbolic-ref", "--delete", "refs/remotes/origin/HEAD");
		git(one, "remote", "set-url", "origin", join(work, "nowhere"));
		const failed = await setUp(github.run, one);
		assert.ok(failed.kind === "failed");
		assert.deepEqual([failed.base, failed.isOwn], ["", false]);
	});

	it("is the branch's own when that changed it, else the repository's", async () => {
		bring(one, "setup", "exit 1");
		git(one, "add", ".");
		git(one, "commit", "--quiet", "-m", "Bring a setup");
		const own = await setUp(github.run, one);
		assert.ok(own.kind === "failed" && own.isOwn);

		git(one, "push", "--quiet", "origin", "HEAD:main");
		git(github.clone, "fetch", "--quiet", "origin");
		const everybodys = await setUp(github.run, one);
		assert.ok(everybodys.kind === "failed" && !everybodys.isOwn);
	});

	it("says its own reason where the clone doesn't know its default branch", async () => {
		git(github.clone, "symbolic-ref", "--delete", "refs/remotes/origin/HEAD");
		bring(one, "setup", "exit 3");
		assert.partialDeepStrictEqual(await setUp(github.run, one), {
			kind: "failed",
			why: ".factory/setup ended with code 3.",
			isOwn: false,
		});
	});

	it("is ended when it takes too long", async () => {
		bring(one, "setup", "true");
		const slow = async (program: Program) =>
			program.program === "sh" ? { code: TOOK_TOO_LONG, stdout: "", stderr: "" } : github.run(program);
		const failed = await setUp(slow, one);
		assert.ok(failed.kind === "failed");
		assert.match(failed.why, /longer than 20 minutes/);
	});
});

describe("a teardown", () => {
	it("knows what the setup set, and runs only where a setup ran", async () => {
		bring(one, "teardown", 'echo "$DATABASE_URL" > gone');
		await tearDown(github.run, one);
		assert.equal(existsSync(join(one, "gone")), false);

		bring(one, "setup", 'echo "DATABASE_URL=mine" >> "$FACTORY_ENV"');
		await setUp(github.run, one);
		await tearDown(github.run, one);
		assert.equal(read(one, "gone"), "mine\n");
	});

	it("that fails says so, and what carries the folder's name still ends", async () => {
		bring(one, "setup", "sleep 60 & echo $! > server");
		bring(one, "teardown", "echo oh no; exit 1");
		await setUp(github.run, one);
		assert.equal(await tearDown(github.run, one), ".factory/teardown ended with code 1.\n\noh no");
		assert.equal(existsSync(`/proc/${read(one, "server").trim()}`), false);
	});
});
