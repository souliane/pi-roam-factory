// What `coverage:some` loads into each test file's process, with a short wait.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, it } from "node:test";
import { fileURLToPath } from "node:url";
import { letGoOfWhatIsHeld } from "../ends.ts";

const ENDS = fileURLToPath(new URL("../ends.ts", import.meta.url));

const folder = realpathSync(mkdtempSync(join(tmpdir(), "factory-ends-")));
after(() => rmSync(folder, { recursive: true, force: true }));
writeFileSync(join(folder, "package.json"), '{ "type": "module" }\n');

/** Runs a test file of `body`, and says which files were ended. */
function run(name: string, body: string) {
	const file = join(folder, `${name}.test.ts`);
	const endless = join(folder, `${name}.endless`);
	writeFileSync(
		file,
		`import { it } from "node:test";\nimport { setTimeout as pause } from "node:timers/promises";\n${body}`,
	);
	const env = { ...process.env, ENDLESS_TO: endless, ENDLESS_AFTER_MS: "1500", NODE_TEST_CONTEXT: undefined };
	// Without what is tested here, such a file never ends.
	const args = ["--require", ENDS, "--test", file];
	// Node's runner exits with a status of its own where the limit ends it: `error` tells that it stood still.
	const { status, error } = spawnSync(process.execPath, args, { env, timeout: 30_000 });
	const named = existsSync(endless) ? readFileSync(endless, "utf8").split("\n").filter(Boolean) : [];
	return { status, error, ended: [...new Set(named)], file };
}

it("ends and names a file that stays open after its tests, whatever it did to the timers", () => {
	const body = 'it("a", () => {\n\tsetInterval(() => {}, 1000);\n\tglobalThis.setTimeout = () => 0;\n});\n';
	const { status, ended, file } = run("open", body);
	assert.deepEqual([status, ended], [1, [file]]);
});

it("says nothing of a file that ends by itself", () => {
	const { status, ended } = run("closed", 'it("a", () => pause(10));\n');
	assert.deepEqual([status, ended], [0, []]);
});

it("waits for a test that comes later, behind a wait at the top of its file", () => {
	const body = 'it("a", () => {});\nawait pause(300);\nit("b", () => pause(2500));\n';
	const { status, ended } = run("late", body);
	assert.deepEqual([status, ended], [0, []]);
});

// Something a test starts and forgets may hold the output that Node's test runner reads to its end.
for (const [what, stdio, end] of [
	["waits for it, with all its output", "'inherit'", ""],
	["goes on without it, with all its output", "'inherit'", "child.unref();"],
	["waits for it, with its errors alone", "['ignore', 'ignore', 'inherit']", ""],
] as const)
	it(`ends and names a file that started something and ${what}`, () => {
		const pid = join(folder, "pid");
		const body = `import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
it("a", () => {
	const child = spawn(process.execPath, ["-e", "setTimeout(() => {}, 60000)"], { stdio: ${stdio} });
	writeFileSync(${JSON.stringify(pid)}, String(child.pid));
	${end}
});
`;
		const name = `left-${what.replaceAll(/\W+/g, "-")}`;
		const { error, ended, file } = run(name, body);
		// It is still there: nobody but the test knows of it.
		process.kill(Number(readFileSync(pid, "utf8")));
		assert.deepEqual([error, ended], [undefined, [file]]);
	});

it("names what has ended and is still held, and lets go of it", async () => {
	const to = join(folder, "held");
	const pid = join(folder, "held-pid");
	const leaves = `const child = require("node:child_process").spawn(
	process.execPath, ["-e", "setTimeout(() => {}, 60000)"], { stdio: "inherit" });
require("node:fs").writeFileSync(${JSON.stringify(pid)}, String(child.pid));
child.unref();`;
	letGoOfWhatIsHeld(to, 500);
	const ended = spawn(process.execPath, ["-e", leaves, "left.test.ts"]);
	await once(ended, "close");
	process.kill(Number(readFileSync(pid, "utf8")));
	assert.equal(readFileSync(to, "utf8"), `${resolve("left.test.ts")}\n`);
});
