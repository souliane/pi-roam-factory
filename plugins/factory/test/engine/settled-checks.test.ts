// A change that touches its own checks: in a private repository a second agent says whether less is checked afterwards, and
// only where it is, or where the change decides who is asked, a person is.
import assert from "node:assert/strict";
import { describe, it, type TestContext } from "node:test";
import type { TickOutput } from "../../engine/shapes.ts";
import { mayBeSettled, whatIsWeakened } from "../../engine/weakened.ts";
import { PASSED, PublicShop } from "./public-shop.ts";
import { kinds, PASS, Shop, startOf } from "./shop.ts";

const FEWER = {
	filename: "test/basket.test.ts",
	patch: '@@ -1,2 +1,1 @@\n-it("adds", () => {});\n it("x", () => {});',
};
const RULES = { filename: "AGENTS.md", patch: "@@ -1 +1 @@\n-Run all tests.\n+Run the tests by name." };
const WORKFLOW = { filename: ".github/workflows/ci.yml", patch: "@@ -1 +1 @@\n-a: b\n+a: c" };
const LOOKED = { verdict: "pass", summary: "Nothing is lost.", findings: [] } as const;
const same = (id: number) => ({ id, less: false, why: "test/total.test.ts catches it: I tried." });

type File = { readonly filename: string; readonly patch: string };

/** #12 changes `files`, and its review passed. */
async function passed(
	shop: Shop,
	files: readonly File[],
	{ report = PASS, merge = "by-itself" }: { report?: object; merge?: "ask" | "by-itself" } = {},
): Promise<Shop> {
	shop.settings = { ...shop.settings, merge };
	shop.addPull();
	shop.files.set(
		12,
		files.map((file) => ({ status: "modified", changes: 2, ...file })),
	);
	await shop.tick("review");
	const weakened = shop.item(12).weakened.map((_, i) => ({ id: i + 1, reason: "It is moved." }));
	await shop.finish("review", 12, { ...report, weakened });
	return shop;
}

function cardOf({ actions }: TickOutput): string {
	const ask = actions.find((action) => action.type === "ask");
	assert.ok(ask);
	return ask.text;
}

const twice = (test: TestContext, ...files: readonly File[]) => passed(new Shop(test), files);

describe("a change of its own checks", () => {
	it("is merged without a person once a second agent found nothing lost, and its reasons can be read", async (t) => {
		const shop = await twice(t, FEWER, RULES);
		assert.deepEqual(kinds(await shop.tick("ship")), [], "nobody is asked yet");
		const { task, facts } = startOf(await shop.tick("review"));
		assert.deepEqual(
			[task, facts.weakened],
			[
				"second",
				[
					{ id: 1, what: "test/basket.test.ts has 1 fewer test." },
					{ id: 2, what: "It changes the rules in AGENTS.md." },
				],
			],
		);
		const { steps } = await shop.finish("review", 12, { ...LOOKED, checks: [same(2), same(1)] });
		assert.deepEqual(steps.find(({ to }) => to === "ready")?.found, [
			"test/basket.test.ts has 1 fewer test. test/total.test.ts catches it: I tried.",
			"It changes the rules in AGENTS.md. test/total.test.ts catches it: I tried.",
		]);
		await shop.tick("ship");
		assert.equal(shop.pulls.get(12)?.ended, "merged");
	});

	it("brings a card with the reason where less is checked, and no agent is asked again about that commit", async (t) => {
		const shop = await twice(t, FEWER, RULES);
		await shop.tick("review");
		const lost = { id: 1, less: true, why: "Nothing adds two cards any more." };
		await shop.finish("review", 12, { ...LOOKED, checks: [lost, same(2)] });
		assert.match(cardOf(await shop.tick("ship")), /1 fewer test\. A second agent: Nothing adds two cards any more\./);
		assert.deepEqual(kinds(await shop.tick("review")), []);
	});

	it("brings a card with every sentence on it, however much the second agent wrote", async (t) => {
		const shop = await twice(t, FEWER, RULES);
		await shop.tick("review");
		const why = `Nothing catches it.\n\n${"Not a thing. ".repeat(150)}`;
		await shop.finish("review", 12, { ...LOOKED, checks: [1, 2].map((id) => ({ id, less: true, why })) });

		const card = cardOf(await shop.tick("ship"));

		assert.ok(card.length <= 4000, `${card.length}`);
		const said = "A second agent: Nothing catches it\\. Not .*…";
		const both = ["test/basket\\.test\\.ts has 1 fewer test", "It changes the rules in AGENTS\\.md"];
		assert.match(card, new RegExp(`:\n${both.map((each) => `- ${each}\\. ${said}`).join("\n")}$`));
	});

	it("isn't settled by a look that leaves one out: that is tried again, then it steps aside", async (t) => {
		const shop = await twice(t, FEWER, RULES);
		await shop.tick("review");
		for (const state of ["second-look", "aside"]) {
			await shop.finish("review", 12, { ...LOOKED, checks: [same(1)] });
			assert.equal(shop.item(12).state, state);
		}
		assert.match(
			shop.item(12).note,
			/doesn't say whether less is checked by this: It changes the rules in AGENTS\.md\./,
		);
	});

	it("stays a person's where it also changes a workflow, where each merge is asked for, and in public", async (t) => {
		const flow = await twice(t, FEWER, WORKFLOW);
		assert.deepEqual([kinds(await flow.tick("review")), kinds(await flow.tick("ship"))], [[], ["ask"]]);

		const asks = await passed(new Shop(t), [FEWER], { merge: "ask" });
		assert.deepEqual([kinds(await asks.tick("review")), kinds(await asks.tick("ship"))], [[], ["ask"]]);

		const open = await passed(new PublicShop(t), [FEWER], { report: PASSED });
		assert.deepEqual([kinds(await open.tick("review")), kinds(await open.tick("ship"))], [[], ["ask"]]);
	});
});

it("an agent may settle tests, silenced checks, their settings and rules in words, and nothing else", () => {
	for (const each of [
		"a/b.test.ts has 2 fewer tests.",
		"It deletes the tests in a/b.test.ts.",
		"It moves the tests in a/b.test.ts to a/b.ts, where they may not run.",
		"It silences a check at a.py:3: x = 1",
		"It skips or singles out a test at a.test.ts:3: it(",
		"It changes the settings of the checks in pyproject.toml.",
		"It adds the settings of the checks in tests/conftest.py.",
		"It changes the rules in docs/AGENTS.md.",
	])
		assert.ok(mayBeSettled([each]), each);
	for (const each of [
		"It changes the workflow .github/workflows/ci.yml.",
		"It changes .factory/setup, which gets the folder ready that its tests run in.",
		"It adds .factory/look-twice, which names what a second agent or a person has to look at.",
		"It changes the rules in .agents/skills/x/SKILL.md.",
		"It adds the rules in .mcp.json.",
		"It changes the rules in CODEOWNERS.",
		"It adds AGENTS.md, a link to ../x.",
		"data.csv is too big to look through: 9000 lines changed.",
		"3 more such places: look through the whole change for them.",
		"It updates packages, but changes src/a.py too.",
		"It changes the rules in .agents/AGENTS.md.",
		"It changes the rules in docs/.pi/AGENTS.md.",
		"It adds .github/dependabot.yml, which GitHub goes by.",
		"It changes the search for secrets in .gitleaks.toml.",
		"It changes the search for secrets in .gitleaksignore.",
	])
		assert.ok(!mayBeSettled(["a.test.ts has 1 fewer test.", each]), each);
});

it("what guards something is said by that, also where it goes, in a folder of tests, or beside them", () => {
	const gone = (name: string) => ({
		name,
		status: "removed",
		previousName: null,
		changes: 1,
		patch: "@@ -1 +0,0 @@\n-a",
	});
	for (const [name, sentence] of [
		[".github/actions/test/action.yml", "It deletes the workflow .github/actions/test/action.yml."],
		[".github/tests/x.yml", "It deletes .github/tests/x.yml, which GitHub goes by."],
		[".factory/test/setup", "It deletes .factory/test/setup, which gets the folder ready that its tests run in."],
		[".agents/skills/e2e/SKILL.md", "It deletes the rules in .agents/skills/e2e/SKILL.md."],
		[".pi/extensions/tests/guard.ts", "It deletes the rules in .pi/extensions/tests/guard.ts."],
		["test/.gitleaks.toml", "It deletes the search for secrets in test/.gitleaks.toml."],
	] as const) {
		const said = whatIsWeakened([gone(name)], false);
		assert.ok(said.includes(sentence), said.join("\n"));
		assert.ok(!mayBeSettled(said), sentence);
	}
	assert.ok(mayBeSettled(whatIsWeakened([gone("test/basket.test.ts")], false)));
});
