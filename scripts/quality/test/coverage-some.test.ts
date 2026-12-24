// `npm run coverage:some` on a made-up repository with one plugin: the lines no named test runs, and how it ends.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import {
	copyFileSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	realpathSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, it } from "node:test";
import { setTimeout } from "node:timers/promises";
import { ROOT } from "../repository.ts";

const COMMAND = join(ROOT, "scripts/quality/coverage-some.ts");
const ME = { GIT_AUTHOR_NAME: "a", GIT_AUTHOR_EMAIL: "a@b", GIT_COMMITTER_NAME: "a", GIT_COMMITTER_EMAIL: "a@b" };

const folders: string[] = [];
after(() => {
	for (const folder of folders) rmSync(folder, { recursive: true, force: true });
});

type Files = Readonly<Record<string, string>>;

function temporary(): string {
	const folder = realpathSync(mkdtempSync(join(tmpdir(), "factory-some-")));
	folders.push(folder);
	return folder;
}

function write(repository: string, files: Files): void {
	for (const [name, text] of Object.entries(files)) {
		mkdirSync(dirname(join(repository, name)), { recursive: true });
		writeFileSync(join(repository, name), text);
	}
}

function git(repository: string, ...args: readonly string[]): string {
	const env = { ...process.env, ...ME };
	const ran = spawnSync("git", args, { cwd: repository, encoding: "utf8", env });
	assert.equal(ran.status, 0, ran.stderr);
	return ran.stdout;
}

function commit(repository: string): void {
	git(repository, "add", "--all");
	git(repository, "commit", "--quiet", "--no-verify", "--message", "more");
}

/** A repository that holds `files`, with `changes` written over them since. */
function madeUp(files: Files, changes: Files = {}): string {
	const repository = temporary();
	symlinkSync(join(ROOT, "node_modules"), join(repository, "node_modules"));
	copyFileSync(join(ROOT, ".c8rc.json"), join(repository, ".c8rc.json"));
	write(repository, {
		".gitignore": "node_modules\n",
		"package.json": '{ "type": "module" }\n',
		"plugins/shop/plugin.json": '{ "name": "acme.shop", "version": "0.0.1", "title": "Shop", "description": "A." }\n',
		...files,
	});
	git(repository, "init", "--quiet");
	commit(repository);
	write(repository, changes);
	return repository;
}

function run(repository: string, ...args: readonly string[]) {
	const { status, stdout, stderr } = spawnSync(process.execPath, [COMMAND, ...args], {
		cwd: repository,
		encoding: "utf8",
		// A command that doesn't end is a failed test, not one that hangs.
		timeout: 90_000,
	});
	const names = (line: RegExp) => [...stderr.matchAll(line)].map(([, name = ""]) => name);
	const missed = names(/^None of these tests runs the changed line (.+)\.$/gm);
	const stayed = names(/^(.+) doesn't end by itself after its tests/gm);
	return { status, stdout, stderr, missed, stayed, said: /^Nothing is missing: .+$/m.exec(stdout)?.[0] };
}

const nothingMissing = (judged: number) =>
	`Nothing is missing: these tests ran every changed line judged (${judged} of them).`;

const testOf = (imports: string, body: string) =>
	`import assert from "node:assert/strict";\nimport { it } from "node:test";\n${imports}\n\nit("works", ${body});\n`;

const PRICE = "export function price(count: number): number {\n\treturn count * 3;\n}\n";
const HALF = `${PRICE}\nexport function half(count: number): number {\n\treturn count / 2;\n}\n`;
const PRICE_TEST = testOf(
	'import * as price from "../price.ts";',
	"() => assert.ok(price.half?.(2) ?? price.price(1))",
);

const BADGE = "export function Badge({ count }: { count: number }) {\n\treturn <b>{count}</b>;\n}\n";
const MANY = BADGE.replace("\treturn", "\tif (count > 9) {\n\t\treturn <b>many</b>;\n\t}\n\treturn");

const FACET = 'import { defineFacet } from "@earendil-works/pi-roam/v1";\n\nexport default defineFacet(() => {});\n';
const BUILDS = testOf(
	'import { fileURLToPath } from "node:url";\nimport { BACKGROUND_CONTEXT } from "@earendil-works/pi-roam/v1";\nimport { pluginFacet } from "@earendil-works/pi-roam/v1/testing";',
	'async () => {\n\tawait pluginFacet(fileURLToPath(new URL("../", import.meta.url)), "server", BACKGROUND_CONTEXT);\n}',
);

// The built facet leaves `unused` out, and would count its lines as run.
const SHELF = ["used", "unused"]
	.map(
		(name) =>
			`export function ${name}(count: number): number {\n\tconst two = [count, count];\n\treturn two.length;\n}\n`,
	)
	.join("\n");

const ADD = "export function add(a: number, b: number): number {\n\treturn a + b;\n}\n";
// Functions of one and two lines, which have no line between their first and their last.
const SHORT = [
	"export const used = (n: number): number => n + 1;",
	"export const half = (n: number): number => n / 2;",
	"export function third(n: number): number { return n / 3; }",
	"export const long = (n: number): number =>",
	"\tn * 1000;",
	"",
].join("\n");

it("names each changed line that none of the named tests ran, wherever it is, and leaves the folder as it was", () => {
	const repository = madeUp(
		{
			"plugins/shop/price.ts": PRICE,
			"plugins/shop/badge.tsx": BADGE,
			"plugins/shop/server.ts": FACET,
			"plugins/shop/test/price.test.ts": PRICE_TEST,
			"plugins/shop/test/badge.test.tsx": testOf(
				'import { renderToStaticMarkup } from "react-dom/server";\nimport { Badge } from "../badge.tsx";',
				'() => assert.equal(renderToStaticMarkup(<Badge count={2} />), "<b>2</b>")',
			),
			"plugins/shop/test/server.test.ts": BUILDS,
			"scripts/till/add.ts": ADD,
			"scripts/till/test/add.test.ts": testOf(
				'import { add } from "../add.ts";',
				"() => assert.equal(add(1, 2), 3)",
			),
		},
		{
			"plugins/shop/price.ts": `${HALF}\nexport function never(count: number): number {\n\treturn count / 4;\n}\n`,
			"plugins/shop/badge.tsx": MANY,
			"plugins/shop/shelf.ts": SHELF,
			"plugins/shop/server.ts": FACET.replace(
				"\n\n",
				'\nimport { used } from "./shelf.ts";\n\nexport const two = used(1);\n',
			),
			"plugins/shop/test/shelf.test.ts": testOf(
				'import { used } from "../shelf.ts";',
				"() => assert.equal(used(1), 2)",
			),
			"plugins/shop/short.ts": SHORT,
			"plugins/shop/test/short.test.ts": testOf(
				'import { used } from "../short.ts";',
				"() => assert.equal(used(1), 2)",
			),
			// No test loads it, and git doesn't know it yet.
			"plugins/shop/unloaded.ts": "export const left = 1;\n",
			// Left out by .c8rc.json.
			"scripts/site/site.ts": "export const left = 1;\n",
			"scripts/till/add.ts": `${ADD}\nexport function take(a: number, b: number): number {\n\treturn a - b;\n}\n`,
		},
	);
	const before = git(repository, "status", "--porcelain", "--ignored");

	const files = ["price.test.ts", "badge.test.tsx", "server.test.ts", "shelf.test.ts", "short.test.ts"].map(
		(file) => `plugins/shop/test/${file}`,
	);
	const { status, missed, said, stderr } = run(repository, "HEAD", ...files, "./scripts/till/test/add.test.ts");

	assert.deepEqual(
		missed.toSorted((a, b) => a.localeCompare(b, "en", { numeric: true })),
		[
			"plugins/shop/badge.tsx:3",
			"plugins/shop/badge.tsx:4",
			"plugins/shop/price.ts:9",
			"plugins/shop/price.ts:10",
			"plugins/shop/price.ts:11",
			"plugins/shop/shelf.ts:6",
			"plugins/shop/shelf.ts:7",
			"plugins/shop/shelf.ts:8",
			"plugins/shop/short.ts:2",
			"plugins/shop/short.ts:3",
			"plugins/shop/short.ts:4",
			"plugins/shop/unloaded.ts:1",
			"scripts/till/add.ts:5",
			"scripts/till/add.ts:6",
			"scripts/till/add.ts:7",
		],
		stderr,
	);
	assert.deepEqual([status, said], [1, undefined]);
	assert.equal(git(repository, "status", "--porcelain", "--ignored"), before);
});

it("says in one sentence that nothing is missing, and how many changed lines it judged", () => {
	const repository = madeUp(
		{ "plugins/shop/price.ts": PRICE, "plugins/shop/test/price.test.ts": PRICE_TEST },
		{ "plugins/shop/price.ts": HALF, "README.md": "A shop.\n" },
	);
	const test = "plugins/shop/test/price.test.ts";
	const uncommitted = run(repository, "HEAD", test);
	assert.deepEqual([uncommitted.status, uncommitted.said], [0, nothingMissing(4)], uncommitted.stderr);

	commit(repository);
	assert.equal(run(repository, "HEAD~1", test).said, nothingMissing(4));
	assert.equal(run(repository, "HEAD", test).said, nothingMissing(0));

	write(repository, { "plugins/shop/test/red.test.ts": testOf("", "() => assert.fail()") });
	const red = run(repository, "HEAD", test, "plugins/shop/test/red.test.ts");
	assert.deepEqual([red.status, red.said], [1, nothingMissing(0)]);
});

it("reads the change in one way, whatever this person's git is set to show", (t) => {
	const shelves = (one: number, three: number) =>
		[one, 2, three, 4, 5].map((count, at) => `export const shelf${at} = ${count};\n`).join("");
	const changed = shelves(10, 30);
	const repository = madeUp(
		{ "plugins/shop/shelves.ts": shelves(1, 3), "plugins/shop/test/quiet.test.ts": testOf("", "() => {}") },
		// The copy is new as a whole, also the line it shares with the file it was copied from.
		{ "plugins/shop/shelves.ts": changed, "plugins/shop/copy.ts": changed },
	);
	for (const [key, value] of [
		["color.ui", "always"],
		["diff.external", "false"],
		["diff.interHunkContext", "3"],
		["diff.renames", "copies"],
		["diff.shift.textconv", "sed 1i//"],
	] as const)
		git(repository, "config", key, value);
	write(repository, { ".git/info/attributes": "*.ts diff=shift\n" });
	process.env.GIT_DIFF_OPTS = "--unified=3";
	t.after(() => delete process.env.GIT_DIFF_OPTS);

	const { status, missed, stderr } = run(repository, "HEAD", "plugins/shop/test/quiet.test.ts");

	assert.deepEqual(
		missed.toSorted((a, b) => a.localeCompare(b)),
		["copy.ts:1", "copy.ts:2", "copy.ts:3", "copy.ts:4", "copy.ts:5", "shelves.ts:1", "shelves.ts:3"].map(
			(line) => `plugins/shop/${line}`,
		),
		stderr,
	);
	assert.equal(status, 1);
});

it("names a test file that doesn't end by itself, and counts what it ran", () => {
	const opens = testOf(
		'import { half } from "../price.ts";',
		"() => {\n\thalf(2);\n\tsetInterval(() => {}, 1000);\n}",
	);
	// Its own process ends, and what it started and forgot goes on, with its output.
	const pid = join(temporary(), "pid");
	const leaves = testOf(
		'import { spawn } from "node:child_process";\nimport { writeFileSync } from "node:fs";',
		`() => {
	const child = spawn(process.execPath, ["-e", "setTimeout(() => {}, 120000)"], { stdio: "inherit" });
	writeFileSync(${JSON.stringify(pid)}, String(child.pid));
	child.unref();
}`,
	);
	const repository = madeUp(
		{ "plugins/shop/price.ts": PRICE },
		{
			"plugins/shop/price.ts": HALF,
			"plugins/shop/test/left.test.ts": leaves,
			"plugins/shop/test/open.test.ts": opens,
			"plugins/shop/test/open.test.tsx": opens,
		},
	);
	const files = ["left.test.ts", "open.test.ts", "open.test.tsx"].map((file) => `plugins/shop/test/${file}`);
	const { status, stayed, said, stderr } = run(repository, "HEAD", ...files);
	process.kill(Number(readFileSync(pid, "utf8")));
	assert.deepEqual(
		[status, stayed.toSorted((a, b) => a.localeCompare(b)), said],
		[1, files, nothingMissing(4)],
		stderr,
	);
});

it("refuses what it can't run, before it runs anything", () => {
	const repository = madeUp({ "plugins/shop/price.ts": PRICE, "plugins/shop/test/price.test.ts": PRICE_TEST });
	const refused = (args: readonly string[], why: RegExp) => {
		const { status, stdout, stderr } = run(repository, ...args);
		assert.deepEqual([status, stdout], [1, ""]);
		assert.match(stderr, why);
	};
	const test = "plugins/shop/test/price.test.ts";
	refused([], /^Name a commit the change began at, and test files: /);
	refused(["HEAD"], /^Name a commit/);
	refused(["HEAD", "plugins/shop/price.ts"], /^No test file of a plugin or of scripts: plugins\/shop\/price\.ts\n$/);
	refused(["HEAD", "plugins/shop/test/none.test.ts"], /^No test file .+: plugins\/shop\/test\/none\.test\.ts\n$/);
	refused(["nowhere", test], /^Nothing here grew from nowhere: there is no change to judge\.\n$/);
});

it("leaves nothing behind when it is interrupted, also through npm, and stops the tests", async () => {
	const waits = testOf(
		'import { writeFileSync } from "node:fs";\nimport { setTimeout } from "node:timers/promises";',
		"async () => {\n\twriteFileSync(String(process.env.STARTED), String(process.pid));\n\tawait setTimeout(60_000);\n}",
	);
	// The line of package.json: npm hands a signal to what it started, which has to be the command itself and no shell.
	const { scripts } = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
	const line = String(scripts["coverage:some"]).replace("scripts/quality/coverage-some.ts", `'${COMMAND}'`);
	const repository = madeUp({
		"package.json": JSON.stringify({ type: "module", scripts: { "coverage:some": line } }),
		"plugins/shop/test/waits.test.ts": waits,
	});
	const before = git(repository, "status", "--porcelain", "--ignored");
	for (const { program, start, signal, code } of [
		{ program: process.execPath, start: [COMMAND], signal: "SIGINT", code: 130 },
		{ program: "npm", start: ["run", "coverage:some", "--"], signal: "SIGTERM", code: 143 },
	] as const) {
		const outside = temporary();
		const started = join(outside, "started");
		const env = { ...process.env, TMPDIR: outside, STARTED: started };
		const args = [...start, "HEAD", "plugins/shop/test/waits.test.ts"];
		const command = spawn(program, args, { cwd: repository, env, stdio: "ignore" });
		const closed = once(command, "close");
		const pid = await written(started);
		assert.equal(own(outside).length, 1);

		command.kill(signal);

		assert.deepEqual(await closed, [code, null]);
		assert.deepEqual(own(outside), []);
		await gone(pid);
	}
	assert.equal(git(repository, "status", "--porcelain", "--ignored"), before);
});

/** The folders the command made for itself. */
const own = (folder: string) => readdirSync(folder).filter((name) => name.startsWith("coverage-some-"));

/** The number in `file`, once it is there. */
async function written(file: string): Promise<number> {
	while (!existsSync(file) || readFileSync(file, "utf8") === "") await setTimeout(50);
	return Number(readFileSync(file, "utf8"));
}

/** Waits for the end of a process: the test's own time limit is the one of this wait. */
async function gone(pid: number): Promise<void> {
	while (isThere(pid)) await setTimeout(50);
}

function isThere(pid: number): boolean {
	try {
		return process.kill(pid, 0);
	} catch {
		return false;
	}
}
