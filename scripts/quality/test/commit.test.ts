// What a commit must say, and what a change that weakens a check has to explain.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { changedFiles, subjectFault, withoutReason } from "../commit.ts";

const SILENCED = `diff --git a/plugins/x/a.ts b/plugins/x/a.ts
index 1..2 100644
--- a/plugins/x/a.ts
+++ b/plugins/x/a.ts
@@ -3,0 +4 @@ function a() {
+// @ts-ignore
`;
const LOWERED = `diff --git a/biome.jsonc b/biome.jsonc
index 1..2 100644
--- a/biome.jsonc
+++ b/biome.jsonc
@@ -9 +9 @@
-"maxLines": 500
+"maxLines": 900
`;
const DELETED = `diff --git a/plugins/x/test/a.test.ts b/plugins/x/test/a.test.ts
deleted file mode 100644
index 1..0
--- a/plugins/x/test/a.test.ts
+++ /dev/null
@@ -1 +0,0 @@
-it("adds up", () => {});
`;
const MOVED = `diff --git a/plugins/x/test/a.test.ts b/plugins/x/old/a.ts
similarity index 100%
rename from plugins/x/test/a.test.ts
rename to plugins/x/old/a.ts
`;
const BRINGS = `diff --git a/package-lock.json b/package-lock.json
index 1..2 100644
--- a/package-lock.json
+++ b/package-lock.json
@@ -9,0 +10 @@
+    "node_modules/left-pad": {
`;

describe("the subject of a commit", () => {
	for (const subject of [
		"fix: say why",
		"feat(engine)!: a new table",
		"Merge main into gift-cards",
		'Revert "fix: say why"',
	])
		it(`may be "${subject}"`, () => assert.equal(subjectFault(`${subject}\n\nMore.`), null));

	for (const subject of ["Engine: say why", "fix:say why", "fix: ", `fix: ${"a".repeat(101)}`, ""])
		it(`may not be "${subject.slice(0, 20)}"`, () =>
			assert.match(subjectFault(subject) ?? "", /Conventional Commit/));
});

it("the message in a file is judged with what is staged, as the hook hands it over", (t) => {
	// A repository of its own: this one may lie here without git, and anything may be staged in it.
	const folder = mkdtempSync(join(tmpdir(), "factory-message-"));
	t.after(() => rmSync(folder, { recursive: true, force: true }));
	const env = {
		...process.env,
		GIT_DIR: join(folder, ".git"),
		GIT_WORK_TREE: folder,
		GIT_AUTHOR_NAME: "a",
		GIT_AUTHOR_EMAIL: "a@b",
		GIT_COMMITTER_NAME: "a",
		GIT_COMMITTER_EMAIL: "a@b",
	};
	const git = (...args: readonly string[]) => {
		const { status, stderr } = spawnSync("git", args, { cwd: folder, env, encoding: "utf8" });
		assert.equal(status, 0, stderr);
	};
	const stage = (scripts: object) => {
		writeFileSync(join(folder, "package.json"), `${JSON.stringify({ scripts }, null, "\t")}\n`);
		git("add", "package.json");
	};
	const program = fileURLToPath(new URL("../commit.ts", import.meta.url));
	const judged = (message: string) => {
		const file = join(folder, "message");
		writeFileSync(file, message);
		return spawnSync("node", [program, "message", file], { env, encoding: "utf8" }).stderr.split("\n")[0];
	};
	git("init", "--quiet");
	stage({ test: "node --test" });
	git("commit", "--quiet", "-m", "one");

	stage({ test: "node --test", shapes: "node test/shapes.ts" });
	assert.equal(judged("test: shapes"), "");
	assert.match(judged("Shapes") ?? "", /^"Shapes" is no Conventional Commit/);
	stage({ test: "true" });
	assert.equal(judged("test: shapes"), "It changes the settings of the checks in package.json.");
	assert.equal(judged("Merge main into gift-cards"), "");

	// What a merge brings in has had its reason on the other branch, whatever the merge is called.
	writeFileSync(join(folder, ".git/hooks/commit-msg"), `#!/bin/sh\nexec node "${program}" message "$1"\n`, {
		mode: 0o755,
	});
	git("checkout", "--quiet", "-b", "other");
	git("commit", "--quiet", "-m", "test: shapes\n\nWeakens: package.json: only a try");
	git("checkout", "--quiet", "-");
	git("merge", "--quiet", "--no-ff", "-m", "chore: other goes into this", "other");
});

it("a change may not grow the product past its ceiling", (t) => {
	const folder = mkdtempSync(join(tmpdir(), "factory-ceiling-"));
	t.after(() => rmSync(folder, { recursive: true, force: true }));
	const who = { GIT_AUTHOR_NAME: "a", GIT_AUTHOR_EMAIL: "a@b", GIT_COMMITTER_NAME: "a", GIT_COMMITTER_EMAIL: "a@b" };
	const env = { ...process.env, ...who, GIT_DIR: join(folder, ".git"), GIT_WORK_TREE: folder };
	const git = (...args: readonly string[]) =>
		assert.equal(spawnSync("git", args, { cwd: folder, env, encoding: "utf8" }).status, 0);
	const program = fileURLToPath(new URL("../commit.ts", import.meta.url));
	/** What is said of a change to ten lines of product, beside a test and what is made, under a ceiling of `most`. */
	const said = (most: number) => {
		git("checkout", "--quiet", "-B", "next", "main");
		for (const [name, text] of Object.entries({
			"scripts/quality/most-lines.txt": `${most}\n`,
			"plugins/shop/web.tsx": "a\n".repeat(7),
			"plugins/shop/look.css": "a\n".repeat(3),
			"plugins/shop/test/web.test.tsx": "a\n".repeat(50),
			"plugins/shop/texts.generated.ts": "a\n".repeat(50),
		})) {
			mkdirSync(dirname(join(folder, name)), { recursive: true });
			writeFileSync(join(folder, name), text);
		}
		git("add", ".");
		git("commit", "--quiet", "-m", "feat: a shop");
		return spawnSync("node", [program, "since", "main"], { env, encoding: "utf8" }).stderr.split("\n")[0];
	};
	git("init", "--quiet", "--initial-branch=main");
	writeFileSync(join(folder, "package.json"), JSON.stringify({ version: "0.0.1" }));
	git("add", ".");
	git("commit", "--quiet", "-m", "feat: the first");

	assert.equal(said(10), "");
	assert.match(said(9) ?? "", /^The product has 10 lines now, and .* allows 9\. Take something out/);
});

describe("the reason in the text of a pull request", () => {
	/** The step of the workflow, as GitHub runs it, where the text of the pull request is `text`. */
	const judged = (t: TestContext, text: string) => {
		const folder = mkdtempSync(join(tmpdir(), "factory-words-"));
		t.after(() => rmSync(folder, { recursive: true, force: true }));
		const env = {
			...process.env,
			GIT_DIR: join(folder, ".git"),
			GIT_WORK_TREE: folder,
			GIT_CONFIG_GLOBAL: "/dev/null",
			GIT_CONFIG_NOSYSTEM: "1",
			PATH: `${folder}/bin:${process.env.PATH}`,
			TEXT: text,
			BASE: "main",
			NUMBER: "12",
		};
		const git = (...args: readonly string[]) => {
			const who = ["-c", "user.name=Dana", "-c", "user.email=dana@acme.example"];
			assert.equal(spawnSync("git", [...who, ...args], { cwd: folder, env }).status, 0, args.join(" "));
		};
		mkdirSync(join(folder, "bin"));
		writeFileSync(join(folder, "bin", "gh"), '#!/bin/sh\n[ "$3" = 12 ] && printf "%s" "$TEXT"\n', { mode: 0o755 });
		writeFileSync(join(folder, "a.test.ts"), 'it("adds up", () => {});\n');
		git("init", "--quiet", "--initial-branch=main");
		git("add", "a.test.ts");
		git("commit", "--quiet", "-m", "feat: the first");
		git("checkout", "--quiet", "-b", "next");
		git("rm", "--quiet", "a.test.ts");
		git("commit", "--quiet", "-m", "feat: less");
		const root = fileURLToPath(new URL("../../../", import.meta.url));
		const steps = readFileSync(join(root, ".github/workflows/test.yml"), "utf8");
		const [, script = ""] = /name: What is weaker says why\n[\s\S]*?run: \|\n((?: {10}.*\n)+)/.exec(steps) ?? [];
		assert.notEqual(script, "", "the step is there");
		const { status, stderr } = spawnSync("bash", ["-e", "-c", script], { cwd: root, env, encoding: "utf8" });
		return { status, stderr, made: readdirSync(folder).toSorted() };
	};

	it("is enough, and without one it is red as before", (t) => {
		assert.equal(judged(t, "It does less.\r\n\r\nWeakens: a.test.ts: what it tested is gone\r\n").status, 0);
		const { status, stderr } = judged(t, "It does less.");
		assert.equal(status, 1);
		assert.match(stderr, /It deletes the tests in a\.test\.ts\./);
	});

	it("is read and never run, whatever stands in it", (t) => {
		const { status, made } = judged(
			t,
			'$(touch "$GIT_WORK_TREE/ran") `touch ran`"; touch ran; "\nWeakens: a.test.ts: it is gone now',
		);
		assert.deepEqual([status, made], [0, [".git", "bin"]]);
	});
});

describe("a change that weakens a check", () => {
	for (const [what, diff, file, sentence] of [
		["brings a package", BRINGS, "package-lock.json", "`package-lock.json` brings `left-pad`."],
		["silences one", SILENCED, "plugins/x/a.ts", "It silences a check at plugins/x/a.ts:4: // @ts-ignore"],
		["lowers a limit", LOWERED, "biome.jsonc", "It changes the settings of the checks in biome.jsonc."],
		["deletes tests", DELETED, "plugins/x/test/a.test.ts", "It deletes the tests in plugins/x/test/a.test.ts."],
		[
			"moves tests away",
			MOVED,
			"plugins/x/old/a.ts",
			"It moves the tests in plugins/x/test/a.test.ts to plugins/x/old/a.ts, where they may not run.",
		],
	] as const) {
		it(`is told when it ${what}`, () => {
			assert.deepEqual(withoutReason(changedFiles(diff), "fix: a"), [sentence]);
		});

		it(`passes when it ${what} and says why`, () => {
			const message = `fix: a\n\nWeakens: ${file}: the platform changed under it`;
			assert.deepEqual(withoutReason(changedFiles(diff), message), []);
		});
	}

	it("needs more than a word as the reason, and the right file", () => {
		for (const line of ["Weakens: plugins/x/a.ts: because", "Weakens: plugins/x/b.ts: the platform changed"])
			assert.equal(withoutReason(changedFiles(SILENCED), `fix: a\n\n${line}`).length, 1);
	});

	it("may give the reason in place", () => {
		const reasoned = SILENCED.replace("@ts-ignore", "biome-ignore lint/a11y/noAutofocus: the only field there is");
		assert.deepEqual(withoutReason(changedFiles(reasoned), "fix: a"), []);
	});

	it("is told for each of many files", () => {
		const many = Array.from({ length: 60 }, (_, at) => SILENCED.replaceAll("a.ts", `a${at}.ts`)).join("");
		assert.equal(withoutReason(changedFiles(many), "fix: a").length, 60);
	});
});
