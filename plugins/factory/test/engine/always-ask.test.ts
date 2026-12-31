// What a repository names with `ask` in .factory/look-twice: a person is asked before it is merged, whatever the rule.
import assert from "node:assert/strict";
import { describe, it, type TestContext } from "node:test";
import { asksIn, EVERY_MERGE } from "../../engine/sensitive.ts";
import type { TickOutput } from "../../engine/shapes.ts";
import { changed, nameForASecondLook } from "./samples.ts";
import { kinds, PASS, Shop, startOf } from "./shop.ts";

const VERSION = { filename: "VERSION", status: "modified", patch: "@@ -1 +1 @@\n-1.4.0\n+1.5.0" };
const CART = { filename: "src/cart.py", status: "modified", patch: "@@ -1 +1 @@\n-a\n+b" };
const PASSAGE = "It changes `VERSION`, which this repository always asks about:\n-1.4.0\n+1.5.0";
const ALWAYS = "This repository always asks before a merge.";

type File = { filename: string; status: string; previous_filename?: string; patch?: string };

/** #12 changes `files` where the factory merges by itself, and its review passed. */
async function reviewed(test: TestContext, named: string, files: File[], report: object = {}) {
	const shop = new Shop(test);
	shop.settings = { ...shop.settings, merge: "by-itself" };
	nameForASecondLook(shop, named);
	const pull = shop.addPull();
	shop.files.set(12, files);
	await shop.tick("review");
	await shop.finish("review", 12, { ...PASS, ...report });
	return { shop, pull };
}

function cardOf({ actions }: TickOutput): string {
	const ask = actions.find((action) => action.type === "ask");
	assert.ok(ask?.type === "ask", JSON.stringify(actions));
	return ask.text;
}

const isMerged = (shop: Shop) => shop.writes.some(({ path }) => String(path).endsWith("/merge"));

describe("a file that a repository always asks about", () => {
	it("is never merged by itself: the card names it with its changed lines, and a yes merges", async (t) => {
		const { shop } = await reviewed(t, "ask VERSION\n", [VERSION, CART]);

		assert.ok(cardOf(await shop.tick("ship")).includes(`\n\n${PASSAGE}`));
		assert.deepEqual([shop.item(12).state, shop.item(12).sensitive], ["asked-to-merge", []], "no second look");
		assert.equal(isMerged(shop), false);

		await shop.answer("ship", 12, "merge", "Merge");
		assert.ok(isMerged(shop));
	});

	it("leaves a change of other files to be merged by itself", async (t) => {
		const { shop } = await reviewed(t, "ask VERSION\n", [CART]);
		assert.deepEqual(kinds(await shop.tick("ship")), []);
		assert.ok(isMerged(shop));
	});

	it("is asked about also where it moves to another name", async (t) => {
		const moved = { filename: "RELEASE", previous_filename: "VERSION", status: "renamed" };
		const { shop } = await reviewed(t, "ask VERSION\n", [moved]);
		assert.match(
			cardOf(await shop.tick("ship")),
			/\n\nIt changes `VERSION` \(now `RELEASE`\), which this repository always asks about\.(\n\n|$)/,
		);
	});

	it("is looked at twice first, where a line without “ask” names it, too", async (t) => {
		const { shop } = await reviewed(t, "VERSION\nask VERSION\n", [VERSION]);
		assert.deepEqual(kinds(await shop.tick("ship")), [], "nobody is asked yet");
		assert.equal(startOf(await shop.tick("review")).task, "second");
		await shop.finish("review", 12, { verdict: "pass", summary: "Nothing.", findings: [] });

		const card = cardOf(await shop.tick("ship"));
		assert.ok(card.includes(PASSAGE));
		assert.match(card, /It changes files you marked: VERSION\./);
	});

	it("can't be taken out of the list by the change itself", async (t) => {
		const list = { filename: ".factory/look-twice", status: "modified", patch: "@@ -1 +0,0 @@\n-ask VERSION" };
		const reasons = { weakened: [{ id: 1, reason: "Nobody needs it." }] };
		const { shop } = await reviewed(t, "ask VERSION\n", [list, VERSION], reasons);
		const card = cardOf(await shop.tick("ship"));
		assert.ok(card.includes(PASSAGE));
		assert.match(card, /It changes \.factory\/look-twice, which names/);
	});

	it("leaves no agent to settle what else the change weakens: the card comes anyway", async (t) => {
		const fewer = { filename: "test/cart.test.ts", status: "modified", patch: '@@ -1 +0,0 @@\n-it("a", () => {});' };
		for (const [named, file] of [
			["ask VERSION\n", VERSION],
			["ask **\n", CART],
		] as const) {
			const reasons = { weakened: [{ id: 1, reason: "It is gone." }] };
			const { shop } = await reviewed(t, named, [fewer, file], reasons);
			assert.deepEqual(kinds(await shop.tick("review")), [], "no second agent");
			assert.match(cardOf(await shop.tick("ship")), /test\/cart\.test\.ts has 1 fewer test/);
		}
	});

	it("is every file with “ask **”: each merge asks", async (t) => {
		const { shop } = await reviewed(t, "ask **\n", [CART]);
		assert.ok(cardOf(await shop.tick("ship")).includes(`\n\n${ALWAYS}`));
		assert.deepEqual(shop.item(12).asks, [EVERY_MERGE]);
		assert.equal(isMerged(shop), false);
	});

	it("is every file while the list can't be read", async (t) => {
		const { shop } = await reviewed(t, "a\n".repeat(201), [CART]);
		await shop.tick("review");
		await shop.finish("review", 12, { verdict: "pass", summary: "Nothing.", findings: [] });
		assert.ok(cardOf(await shop.tick("ship")).includes(ALWAYS));
		assert.equal(isMerged(shop), false);
	});
});

describe("the lines of such a file, on a card that is full", () => {
	const unseen = `+${"\u200B".repeat(200)}`;
	const workflow = { filename: ".github/workflows/release.yml", status: "added", patch: "@@ -0,0 +1 @@\n+on: push" };
	const added = (...lines: string[]) => ({ ...VERSION, patch: `@@ -0,0 +1,${lines.length} @@\n${lines.join("\n")}` });
	const told = (text: string) => ({ text, blocking: false, private: true, key_got_out: true });

	async function card(test: TestContext, files: File[], found: string, reason: string): Promise<string> {
		const report = { findings: [told(found)], weakened: [{ id: 1, reason }] };
		const { shop } = await reviewed(test, "ask VERSION\nask prices\n", [...files, workflow], report);
		const text = cardOf(await shop.tick("ship"));
		assert.ok(text.length <= 4000, `${text.length}`);
		return text;
	}

	it("push nothing off it that a person decides on, and come last", async (t) => {
		const files = [added(unseen, unseen, unseen, unseen)];
		const text = await card(t, files, "The deploy key got out.", "It releases.");

		assert.match(
			text,
			/\nTold only to you: The deploy key got out\.\n[\s\S]*It adds the workflow [\s\S]*It releases\.\n\nIt changes `VERSION`/,
		);
		assert.doesNotMatch(text, /Cut here/);
	});

	it("share the room that is left with what an agent said of a weaker check", async (t) => {
		const lines = Array.from({ length: 10 }, (_, i) => `+${i}${"x".repeat(200)}`);
		const text = await card(t, [added(...lines)], "y".repeat(1500), "z".repeat(2000));

		assert.match(text, /It adds the workflow [^\n]* The review: z{500,}…\n\nIt changes `VERSION`[^\n]*:\n\+0x{100}/);
		assert.ok(text.endsWith("x…"), text.slice(-100));
		assert.doesNotMatch(text, /Cut here/);
	});

	it("are said to be there where not one of them fits", async (t) => {
		const text = await card(t, [added(`+${"x".repeat(100)}`)], "y".repeat(3594), "It releases.");

		assert.ok(text.endsWith("which this repository always asks about:\n…"), text.slice(-100));
	});

	it("are cut with the names of their files where even those don't fit", async (t) => {
		const prices = Array.from({ length: 5 }, (_, i) => ({ ...CART, filename: `prices/${i}${"p".repeat(200)}` }));
		const text = await card(t, prices, "y".repeat(3400), "It releases.");

		assert.match(text, /y{3400}\n\n[\s\S]*- It adds the workflow [^\n]*\n\nIt changes `prices[\s\S]*\[Cut here: /);
	});
});

describe("what the card says of the files", () => {
	const lines = (count: number, sign = "+") => Array.from({ length: count }, (_, i) => `${sign}${i}`).join("\n");
	const file = (name: string, count: number) => changed(name, `@@ -0,0 +1,${count} @@\n${lines(count)}`);
	const start = (name: string) => `It changes \`${name}\`, which this repository always asks about`;

	it("is nothing where no line asks, or the line has no file", () => {
		for (const patterns of [[], [""], ["src/pay"]]) assert.deepEqual(asksIn([file("VERSION", 1)], patterns), []);
	});

	it("is that each merge is asked for, by “**” or “*”, also of no file", () => {
		for (const patterns of [["**"], ["*"], ["VERSION", "**"]]) assert.deepEqual(asksIn([], patterns), [EVERY_MERGE]);
	});

	it("shows ten changed lines at most over all files, and says how many more there are", () => {
		assert.deepEqual(asksIn([file("a", 10)], ["a"]), [`${start("a")}:\n${lines(10)}`]);
		assert.deepEqual(asksIn([file("a", 11)], ["a"]), [`${start("a")}:\n${lines(10)}\n… and 1 more`]);
		assert.deepEqual(asksIn([file("a", 7), file("b", 5), file("c", 2)], ["a", "b", "c"]), [
			`${start("a")}:\n${lines(7)}`,
			`${start("b")}:\n${lines(3)}\n… and 2 more`,
			`${start("c")}:\n… and 2 more`,
		]);
	});

	it("names a file that is no text without lines", () => {
		assert.deepEqual(asksIn([changed("logo.png")], ["*.png"]), [`${start("logo.png")}.`]);
	});

	it("names five files, and says how many more there are", () => {
		const prices = Array.from({ length: 7 }, (_, i) => changed(`prices/${i}.csv`));
		const passages = asksIn(prices, ["prices/*.csv"]);
		assert.equal(passages.length, 6);
		assert.equal(passages.at(-1), "And 2 more that this repository always asks about.");
		assert.equal(asksIn(prices.slice(0, 5), ["prices/*.csv"]).length, 5);
	});

	it("asks where GitHub may not have listed the file", () => {
		const many = Array.from({ length: 3000 }, (_, i) => changed(`src/${i}.py`));
		assert.deepEqual(asksIn(many, ["VERSION"]), [
			"It has more files than GitHub lists, so perhaps one that this repository always asks about.",
		]);
		assert.deepEqual(asksIn(many.slice(1), ["VERSION"]), []);
	});

	it("cuts a long line, and shows a character that nobody sees", () => {
		const [passage = ""] = asksIn(
			[changed("VERSION", `@@ -1 +1,2 @@\n+1.5\u202E0\n+${"a".repeat(200)}`)],
			["VERSION"],
		);
		assert.match(passage, /\+1\.5⟨U\+202E⟩0\n\+a{119}…$/);
	});

	it("cuts a line and a name as long as the card shows them, and keeps a name on one line", () => {
		const patch = `@@ -0,0 +1 @@\n+${"\u200B".repeat(200)}`;
		const moved = changed(`a\nb${"\u200B".repeat(200)}`, patch, { previousName: "c".repeat(200) });
		const [passage = ""] = asksIn([moved], ["c*"]);
		const [sentence = "", line = ""] = passage.split("\n");

		assert.match(sentence, /^It changes `c{120}…` \(now `a b⟨U\+200B⟩.*…`\), which /);
		assert.equal(line.length, 121);
		assert.ok(sentence.length < 320, `${sentence.length}`);
	});
});
