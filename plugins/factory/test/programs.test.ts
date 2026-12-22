// Starting programs on a machine, with real ones: what a program gets and prints, and the ends that are no end.
import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { NodeExecutionEnv } from "@earendil-works/pi-roam/v1/server";
import { NOT_STARTED, type RunProgram, TOOK_TOO_LONG } from "../engine/run.ts";
import { programsOn } from "../programs.ts";

const folder = mkdtempSync(join(tmpdir(), "factory-programs-"));
let run: RunProgram;
let shell: string | undefined;

before(async () => {
	// A `gh` of our own, found only through the search path of a login shell that also talks. Nothing else is on that path:
	// the machine may have a real one.
	const gh = join(folder, "gh");
	writeFileSync(
		gh,
		'#!/bin/sh\ncase "$1" in wait) exec /bin/sleep 30;; fail) echo no >&2; exit 4;; *) printf "%s|" "$@"; /bin/cat;; esac\n',
	);
	const talking = join(folder, "shell");
	writeFileSync(talking, `#!/bin/sh\necho "Now using node v26"\nPATH=${folder} exec /bin/sh -c "$2"\n`);
	for (const file of [gh, talking]) chmodSync(file, 0o755);
	shell = process.env.SHELL;
	process.env.SHELL = talking;
	run = await programsOn({ env: new NodeExecutionEnv({ cwd: folder }), platform: "posix" }, context);
});
after(() => {
	if (shell === undefined) delete process.env.SHELL;
	else process.env.SHELL = shell;
	rmSync(folder, { recursive: true, force: true });
});

const start = { program: "gh", timeoutMs: 10_000 } as const;

describe("a program", () => {
	it("gets its words as they are and its input, and leaves no file behind", async () => {
		const files = readdirSync(tmpdir()).filter((name) => name.startsWith("factory-")).length;
		const args = ["api", "$(id)", "a b", "`x`; 'y'"];
		assert.deepEqual(await run({ ...start, args, stdin: 'öl $HOME\n"' }), {
			code: 0,
			stdout: "api|$(id)|a b|`x`; 'y'|öl $HOME\n\"",
			stderr: "",
		});
		assert.equal(readdirSync(tmpdir()).filter((name) => name.startsWith("factory-")).length, files);
	});

	it("that fails tells its code and its words", async () => {
		assert.deepEqual(await run({ ...start, args: ["fail"] }), { code: 4, stdout: "", stderr: "no\n" });
	});

	it("that takes too long, or isn't there, ends with a code of ours", async () => {
		assert.deepEqual(await run({ ...start, args: ["wait"], timeoutMs: 200 }), {
			code: TOOK_TOO_LONG,
			stdout: "",
			stderr: "it took longer than 0.2 seconds",
		});
		rmSync(join(folder, "gh"));
		assert.equal((await run({ ...start, args: ["x"] })).code, NOT_STARTED);
		assert.notEqual((await run({ ...start, args: ["x"], stdin: "y" })).code, 0);
	});
});
