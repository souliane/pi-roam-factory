// What a change makes weaker about its own checks, found without an agent, and what follows from it.
import assert from "node:assert/strict";
import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { whatIsWeakened } from "../../engine/weakened.ts";
import { git, openOrigin, pushBranch } from "./played-git.ts";
import { changed as file } from "./samples.ts";
import { kinds, PASS, Shop } from "./shop.ts";

const LINK = "@@ -0,0 +1 @@\n+../AGENTS.md\n\\ No newline at end of file";

describe("what weakens a check", () => {
	for (const name of [
		"AGENTS.md",
		"web/AGENTS.override.md",
		"agents.md",
		"CLAUDE.md",
		".agents/skills/money/SKILL.md",
		"web/.agents/skills/money/SKILL.md",
		".pi/skills/money/SKILL.md",
		".pi/prompts/release.md",
		".pi/settings.json",
		".pi/mcp.json",
		".mcp.json",
		".claude/skills/money/SKILL.md",
		".cursorrules",
	])
		it(`is a change of ${name}, which agents go by: also one that is added or taken away`, () => {
			const found = (status: string) => whatIsWeakened([file(name, null, { status, changes: 0 })], false);
			assert.deepEqual(["added", "modified", "removed"].map(found), [
				[`It adds the rules in ${name}.`],
				[`It changes the rules in ${name}.`],
				[`It deletes the rules in ${name}.`],
			]);
		});

	for (const [name, what] of [
		[".factory", ".factory, which gets the folder ready that its tests run in"],
		[".Factory", ".Factory, which gets the folder ready that its tests run in"],
		[".factory/look-twice", ".factory/look-twice, which names what a second agent or a person has to look at"],
		[".factory/setup", ".factory/setup, which gets the folder ready that its tests run in"],
		[".github", "the workflow .github"],
		[".github/workflows", "the workflow .github/workflows"],
		[".github/actions", "the workflow .github/actions"],
		[".agents", "the rules in .agents"],
		[".agents/skills", "the rules in .agents/skills"],
		[".pi", "the rules in .pi"],
		[".claude", "the rules in .claude"],
		[".cursor", "the rules in .cursor"],
		["AGENTS.md", "the rules in AGENTS.md"],
		["CONTRIBUTING.md", "the rules in CONTRIBUTING.md"],
	] as const)
		it(`is a link in the place of ${name}, which GitHub shows as one new file`, () => {
			const link = file(name, "@@ -0,0 +1 @@\n+tools/f\n\\ No newline at end of file", { status: "added" });
			assert.deepEqual(whatIsWeakened([link], false), [`It adds ${what}.`]);
		});

	it("isn't a file that is only called nearly so", () => {
		const names = [
			".factory-worktrees/x",
			".githubbed",
			".factory.md",
			".pipelines/build.yml",
			"docs/agents.html",
			"src/agents/skill.ts",
			".pip/x",
			"docs/mcp.json",
		];
		assert.deepEqual(
			whatIsWeakened(
				names.map((name) => file(name, "@@ -1 +1 @@\n-a\n+b")),
				false,
			),
			[],
		);
	});

	for (const [what, change, found] of [
		[
			"a deleted test file",
			file("tests/test_cart.py", null, { status: "removed" }),
			"It deletes the tests in tests/test_cart.py.",
		],
		[
			"a test that moved out of the tests",
			file("old/cart.py", null, { status: "renamed", previousName: "tests/test_cart.py", changes: 0 }),
			"It moves the tests in tests/test_cart.py to old/cart.py, where they may not run.",
		],
		[
			"fewer tests",
			file(
				"tests/test_cart.py",
				"@@ -1,4 +1,2 @@\n-def test_empty():\n-    pass\n-async def test_full():\n+def test_all():\n",
			),
			"tests/test_cart.py has 1 fewer test.",
		],
		[
			"a skipped test",
			file("test/cart.test.js", '@@ -8,1 +8,2 @@\n   a\n+  it.skip("adds up", () => {'),
			'It skips or singles out a test at test/cart.test.js:9: it.skip("adds up", () => {',
		],
		[
			"a test that runs alone",
			file("test/cart.test.js", '@@ -8 +8 @@\n-  it("adds up"\n+  it.only("adds up"'),
			'It skips or singles out a test at test/cart.test.js:8: it.only("adds up"',
		],
		["noqa", file("a.py", "@@ -1 +1 @@\n+x = 1  # noqa: E501"), "It silences a check at a.py:1: x = 1  # noqa: E501"],
		[
			"type: ignore",
			file("a.py", "@@ -1 +3 @@\n+f(x)  # type: ignore[arg]"),
			"It silences a check at a.py:3: f(x)  # type: ignore[arg]",
		],
		[
			"eslint-disable",
			file("a.js", "@@ -1 +1 @@\n+// eslint-disable-next-line"),
			"It silences a check at a.js:1: // eslint-disable-next-line",
		],
		[
			"a lower limit",
			file("pyproject.toml", "@@ -9 +9 @@\n-fail_under = 95\n+fail_under = 80"),
			"It changes the settings of the checks in pyproject.toml.",
		],
		[
			"other settings of a tool",
			file("web/tsconfig.json", '@@ -9 +9 @@\n-"strict": true'),
			"It changes the settings of the checks in web/tsconfig.json.",
		],
		[
			"a workflow",
			file(".github/workflows/test.yml", "@@ -1 +1 @@\n-a\n+b"),
			"It changes the workflow .github/workflows/test.yml.",
		],
		[
			"a new workflow",
			file(".github/workflows/x.yml", "@@ -0,0 +1 @@\n+b", { status: "added" }),
			"It adds the workflow .github/workflows/x.yml.",
		],
		[
			"a setup of the folder the tests run in",
			file(".factory/setup", "@@ -1 +1 @@\n+export PATH=x", { status: "added" }),
			"It adds .factory/setup, which gets the folder ready that its tests run in.",
		],
		[
			"a part of the setup that moved away",
			file("old/setup", null, { status: "renamed", previousName: ".factory/setup", changes: 0 }),
			"It moves .factory/setup to old/setup.",
		],
		["the rules for agents", file("AGENTS.md", "@@ -1 +1 @@\n-a\n+b"), "It changes the rules in AGENTS.md."],
		[
			"a new conftest.py, which can skip the tests of its folder",
			file("tests/conftest.py", "@@ -0,0 +1 @@\n+collect_ignore_glob = ['*']", { status: "added" }),
			"It adds the settings of the checks in tests/conftest.py.",
		],
		[
			"a new list of what the search for secrets passes over",
			file(".gitleaksignore", "@@ -0,0 +1 @@\n+abc:a.py:generic-api-key:3", { status: "added" }),
			"It adds the search for secrets in .gitleaksignore.",
		],
		[
			"a changed list of what the search for secrets passes over",
			file("web/.gitleaksignore", "@@ -1 +1 @@\n-a\n+b"),
			"It changes the search for secrets in web/.gitleaksignore.",
		],
		[
			"the rules for whoever works here",
			file(".github/CONTRIBUTING.md", "@@ -1 +1 @@\n-a\n+b"),
			"It changes the rules in .github/CONTRIBUTING.md.",
		],
		...(
			[
				["a workflow", ".github/workflows/test.yml", "the workflow .github/workflows/test.yml"],
				["settings of a tool", "tsconfig.json", "the settings of the checks in tsconfig.json"],
				["hooks", ".pre-commit-config.yaml", "the settings of the checks in .pre-commit-config.yaml"],
				[
					"a file with settings among other things",
					"pyproject.toml",
					"the settings of the checks in pyproject.toml",
				],
			] as const
		).map(
			([what, previousName, found]) =>
				[
					`${what} that moves away`,
					file("docs/old.txt", null, { status: "renamed", previousName, changes: 0 }),
					`It moves ${found} to docs/old.txt.`,
				] as const,
		),
		[
			"rules that move away",
			file("docs/old.md", null, { status: "renamed", previousName: "AGENTS.md", changes: 0 }),
			"It moves the rules in AGENTS.md to docs/old.md.",
		],
		[
			"a workflow with another name and other lines",
			file(".github/workflows/checks.yml", "@@ -1 +1 @@\n-a\n+b", {
				status: "renamed",
				previousName: ".github/workflows/test.yml",
				changes: 2,
			}),
			"It moves the workflow .github/workflows/test.yml to .github/workflows/checks.yml and changes it.",
		],
		[
			"a link among the setup",
			file(".factory/rules", LINK, { status: "added", isLink: true }),
			"It adds .factory/rules, a link to ../AGENTS.md.",
		],
		[
			"rules that lead elsewhere now",
			file("AGENTS.md", LINK.replace("-0,0 +1 @@", "-1 +1 @@\n-old.md"), { isLink: true }),
			"It changes AGENTS.md, a link to ../AGENTS.md.",
		],
	] as const)
		it(`is ${what}`, () => {
			assert.deepEqual(whatIsWeakened([change], false), [found]);
		});

	for (const name of [
		".jscpd.json",
		"knip.jsonc",
		".dependency-cruiser.mjs",
		".c8rc.json",
		"stryker.config.mjs",
		"_typos.toml",
		"rules/no-silent-catch.grit",
		"conftest.py",
		".semgrepignore",
		".shellcheckrc",
		".husky/pre-commit",
		"lefthook.yml",
		"web/lefthook.yaml",
	])
		it(`is a change in ${name}`, () => {
			const change = file(name, "@@ -1 +1 @@\n-a\n+b");
			assert.deepEqual(whatIsWeakened([change], false), [`It changes the settings of the checks in ${name}.`]);
		});

	for (const [what, change] of [
		["a new package", file("pyproject.toml", '@@ -9 +9 @@\n+  "httpx>=1",')],
		["a new test", file("tests/test_cart.py", "@@ -1 +1,2 @@\n+def test_new():\n+    pass")],
		["a silenced check that goes", file("a.py", "@@ -1 +1 @@\n-x = 1  # noqa\n+x = 1")],
		["plain code", file("src/cart.py", "@@ -1 +1 @@\n-skip = 1\n+ignore = 2")],
		["new settings", file("biome.json", "@@ -0,0 +1 @@\n+{}", { status: "added" })],
		["a server that is called again", file("src/api.ts", "@@ -1 +1 @@\n+const call = { retries: 3 };")],
		["a call of flaky() outside the tests", file("src/api.ts", "@@ -1 +1 @@\n+await flaky(send);")],
		["a test that is run once", file("test/cart.test.js", "@@ -1 +1 @@\n+const options = { retries: 0 };")],
		["a job that fails", file("test/cart.test.js", "@@ -1 +1 @@\n+assert.ok(job.fails());")],
		["a sentence of a README about flaky()", file("README.md", "@@ -1 +1 @@\n+No test is `flaky(` here.")],
		["a sentence in docs/ about nosemgrep", file("docs/security.md", "@@ -1 +1 @@\n+Never write nosemgrep.")],
	] as const)
		it(`is not ${what}`, () => {
			assert.deepEqual(whatIsWeakened([change], false), []);
		});

	for (const [what, name, line] of [
		["silences a check", "a.py", 'key = "made-up"  # gitleaks:allow'],
		["silences a check", "a.py", "eval(text)  # nosemgrep"],
		["silences a check", "run.sh", "# shellcheck disable=SC2086"],
		["silences a check", "a.py", "# mypy: ignore-errors"],
		["silences a check", "a.js", "// prettier-ignore"],
		["skips or singles out a test", "test/cart.test.js", "test.describe.configure({ retries: 2 });"],
		["skips or singles out a test", "scripts/test.sh", "pytest --reruns 3"],
		["skips or singles out a test", "tests/test_cart.py", "@flaky(max_runs=3)"],
		["skips or singles out a test", "jest.setup.js", "jest.retryTimes(3);"],
		["skips or singles out a test", "a.test.ts", 'it.skipIf(isSlow)("adds up", () => {'],
		["skips or singles out a test", "a.test.ts", 'test.runIf(isFast)("adds up", () => {'],
		["skips or singles out a test", "a.test.ts", 'describe.fails("the cart", () => {'],
		["skips or singles out a test", "a.test.ts", 'it.failing("adds up", () => {'],
		["skips or singles out a test", "tests/test_cart.py", "@unittest.expectedFailure"],
		["skips or singles out a test", "tests/test_cart.py", 'httpx = pytest.importorskip("httpx")'],
	] as const)
		it(`is a line with ${line}`, () => {
			const change = file(name, `@@ -1 +1 @@\n+${line}`);
			assert.deepEqual(whatIsWeakened([change], false), [`It ${what} at ${name}:1: ${line}`]);
		});

	it("is looked for without delay in a line of 100,000 characters", () => {
		const starts = ["#", "# ", "# shellcheck ", "mypy: ", "retries: ", "pytest.", "it.", "--rerun", "jest."];
		const long = starts.flatMap((start) => [
			start.repeat(Math.ceil(100_000 / start.length)),
			start.padEnd(100_000, " "),
		]);
		const changes = long.map((line) => file("test/long.test.js", `@@ -1 +1 @@\n+${line}`));
		const began = performance.now();
		whatIsWeakened(changes, false);
		assert.ok(performance.now() - began < 2000);
	});

	it("is said of what GitHub finds too big to show, and of settings in it", () => {
		const big = { changes: 4000 };
		assert.deepEqual(whatIsWeakened([file("tests/test_all.py", null, big), file("package.json", null, big)], false), [
			"tests/test_all.py is too big to look through: 4000 lines changed.",
			"package.json is too big to look through: 4000 lines changed.",
			"It changes the settings of the checks in package.json.",
		]);
	});

	for (const name of ["package-lock.json", "uv.lock", "pnpm-lock.yaml", "bun.lockb", "go.sum"])
		it(`is not a big ${name} in an update`, () => {
			assert.deepEqual(whatIsWeakened([file(name, null, { changes: 4000 })], true), []);
		});

	it("is not a text for people that speaks of one", () => {
		assert.deepEqual(whatIsWeakened([file("docs/checks.md", "@@ -1 +1 @@\n+Never write `# noqa` here.")], false), []);
	});

	it("is not a picture", () => {
		assert.deepEqual(whatIsWeakened([file("logo.png", null, { changes: 0 })], false), []);
	});

	it("is cut when there is too much of it", () => {
		const patch = `@@ -1,1 +1,60 @@\n${"+x  # noqa\n".repeat(60)}`;
		const found = whatIsWeakened([file("a.py", patch)], false);
		assert.equal(found.length, 41);
		assert.match(String(found.at(-1)), /^20 more such places/);
	});
});

describe("a change that weakens its own checks", () => {
	const SKIPS = { filename: "test/cart.test.js", status: "modified", patch: "@@ -1 +1 @@\n+it.skip('a')" };

	it("passes only with a reason for each, is looked at twice, and the card names them where a check is lost", async (t) => {
		const shop = new Shop(t);
		shop.settings = { ...shop.settings, merge: "by-itself" };
		shop.addPull();
		shop.files.set(12, [SKIPS]);

		const [start] = (await shop.tick("review")).actions;
		assert.ok(start?.type === "start");
		const what = "It skips or singles out a test at test/cart.test.js:1: it.skip('a')";
		assert.deepEqual(start.facts.weakened, [{ id: 1, what }]);

		assert.deepEqual(kinds(await shop.finish("review", 12, PASS)), ["start"]);
		await shop.finish("review", 12, { ...PASS, weakened: [{ id: 1, reason: "It tests a page that is gone." }] });
		assert.equal(shop.item(12).state, "found");
		assert.match(String(shop.writes[0]?.body), /it\.skip\('a'\) Reason: It tests a page that is gone\./);

		await shop.tick("review");
		const checks = [{ id: 1, less: true, why: "Nothing opens it any more." }];
		await shop.finish("review", 12, { verdict: "pass", summary: "One is lost.", findings: [], checks });
		const [ask] = (await shop.tick("ship")).actions;
		assert.ok(ask?.type === "ask");
		assert.match(
			ask.text,
			/touches its own checks[\s\S]*it\.skip\('a'\) A second agent: Nothing opens it any more\.$/,
		);
	});

	it("is one that brings a skill for the agents, too: never merged without a yes", async (t) => {
		const shop = new Shop(t);
		shop.settings = { ...shop.settings, merge: "by-itself" };
		const pull = shop.addPull();
		const skill = {
			filename: ".agents/skills/money/SKILL.md",
			status: "added",
			patch: "@@ -0,0 +1 @@\n+Round once.",
		};
		shop.files.set(12, [skill]);
		await shop.tick("review");
		await shop.finish("review", 12, { ...PASS, weakened: [{ id: 1, reason: "It holds everywhere." }] });

		const [ask] = (await shop.tick("ship")).actions;
		assert.ok(ask?.type === "ask");
		assert.match(ask.text, /It adds the rules in \.agents\/skills\/money\/SKILL\.md\./);
		assert.equal(pull.ended, null);
	});

	it("says on the card that there is more than fits on it", async (t) => {
		const shop = new Shop(t);
		shop.addPull();
		const long = `src/${"a".repeat(200)}`;
		const files = Array.from({ length: 30 }, (_, at) => ({ ...SKIPS, filename: `${long}/${at}.test.js` }));
		shop.files.set(12, files);
		await shop.tick("review");
		const weakened = files.map((_, at) => ({ id: at + 1, reason: "It tests a page that is gone." }));
		await shop.finish("review", 12, { ...PASS, weakened });

		const [ask] = (await shop.tick("ship")).actions;

		assert.ok(ask?.type === "ask");
		assert.ok(ask.text.length <= 4000, `${ask.text.length}`);
		assert.match(ask.text, /\n\n\[Cut here: \d{4} more characters don't fit on a card\.\]$/);
	});

	it("says on the card which reason was missing", async (t) => {
		const shop = new Shop(t);
		shop.settings = { ...shop.settings, tries: 1 };
		shop.addPull();
		shop.files.set(12, [SKIPS]);
		await shop.tick("review");
		await shop.finish("review", 12, { ...PASS, weakened: [{ id: 1, reason: " " }] });

		assert.match(shop.item(12).note, /passed it without a reason for this: It skips or singles out/);
	});
});

it("the card says of a link that it is one, and where it leads", async (t) => {
	const shop = new Shop(t, { realGit: true });
	const work = openOrigin(shop);
	mkdirSync(join(work, ".factory"));
	symlinkSync("../AGENTS.md", join(work, ".factory", "rules"));
	writeFileSync(join(work, ".factory", "names"), "one line without an end");
	// To git these say "but for" and "from the top", unless it is told to take them as they are.
	const odd = [":!x", ":(top)y", ".factory/*"];
	for (const name of odd) symlinkSync("elsewhere", join(work, name));
	git(work, "add", ".");
	pushBranch(work, "factory/7-add-a-gift-card", "# Shop\nMore\n");
	git(work, "commit", "--quiet", "--amend", "--all", "-m", "Links");
	const amended = git(work, "rev-parse", "HEAD");
	git(work, "push", "--quiet", "--force", "origin", `${amended}:refs/pull/12/head`);
	shop.addPull({ headRefOid: amended });
	const added = (filename: string, line: string) => ({
		filename,
		status: "added",
		changes: 1,
		patch: `@@ -0,0 +1 @@\n+${line}\n\\ No newline at end of file`,
	});
	shop.files.set(12, [
		added(".factory/rules", "../AGENTS.md"),
		added(".factory/names", "one line without an end"),
		...odd.map((name) => added(name, "elsewhere")),
	]);
	await shop.tick("review");
	assert.deepEqual(shop.item(12).weakened, [
		"It adds .factory/rules, a link to ../AGENTS.md.",
		"It adds .factory/names, which gets the folder ready that its tests run in.",
		"It adds .factory/*, a link to elsewhere.",
	]);
});

it("a line says when its loop is switched off", async (t) => {
	const shop = new Shop(t);
	shop.loopsOn = ["review"];
	shop.addPull();
	await shop.tick("review");
	await shop.finish("review", 12, PASS);
	await shop.tick("review");

	assert.equal(shop.item(12).note, "The review passed. Waits, since Shipping is switched off.");
});
