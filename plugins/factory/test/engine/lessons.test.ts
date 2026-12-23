// The same kind of mistake in another pull request again: its repair brings one line for AGENTS.md.
import assert from "node:assert/strict";
import { describe, it, type TestContext } from "node:test";
import { ruleIn } from "../../engine/lessons.ts";
import type { Start, TickOutput } from "../../engine/shapes.ts";
import { by, OUTSIDER } from "./played-github.ts";
import { kinds, PASS, Shop } from "./shop.ts";

const MISTAKE = "The price is rounded twice, so a mug costs a cent more.";
const AGAIN = "The shipping is rounded before it is added.";
const wants = (text: string, more: object = {}) => ({
	verdict: "changes",
	summary: "One thing.",
	findings: [{ text, blocking: true, ...more }],
	asked: [{ what: "A voucher", done: true, how: "test_voucher" }],
});

function startIn({ actions }: TickOutput): Start {
	const start = actions.find((action) => action.type === "start");
	assert.ok(start?.type === "start", JSON.stringify(actions));
	return start;
}

/** #12, whose review found a mistake, and the first review of #13, with what it was told. */
async function twoPulls(test: TestContext, first: object = wants(MISTAKE), author = {}) {
	const shop = new Shop(test);
	shop.settings = { ...shop.settings, agents: 9, tries: 1 };
	shop.addPull(author);
	await shop.tick("review");
	if (Object.keys(author).length > 0) await shop.answer("review", 12, "outsider", "Yes, go ahead");
	await shop.finish("review", 12, { ...first });
	const second = addSecond(shop, 13);
	const review = startIn(await shop.tick("review"));
	assert.equal(review.key, "acme/shop#13");
	const earlier = review.facts.earlier_findings as { id: string; pull: number; text: string }[] | undefined;
	return { shop, second, earlier };
}

function addSecond(shop: Shop, number: number) {
	return shop.addPull({
		number,
		headRefName: `factory/${number}-more`,
		url: `https://github.com/acme/shop/pull/${number}`,
	});
}

const facts = async (shop: Shop, number: number) =>
	(await shop.tick("ship")).actions.find((action) => action.type === "start" && action.key.endsWith(`#${number}`)) as
		| Start
		| undefined;

describe("a mistake that was found before", () => {
	it("is shown to the reviewer of another pull request; if it is that again, the repair is to add a rule", async (t) => {
		const { shop, second, earlier } = await twoPulls(t);
		assert.deepEqual(
			earlier?.map(({ pull, text }) => ({ pull, text })),
			[{ pull: 12, text: MISTAKE }],
		);

		await shop.finish("review", 13, wants(AGAIN, { again: earlier![0]!.id }));
		const repair = await facts(shop, 13);
		assert.deepEqual(repair?.facts.lessons, [{ mistake: AGAIN, before: [{ pull: 12, text: MISTAKE }] }]);

		shop.push(second);
		shop.files.set(13, [
			{
				filename: "AGENTS.md",
				status: "modified",
				changes: 1,
				patch: "@@ -3,1 +3,2 @@\n - Money is cents.\n+- Round once, at the end.",
			},
		]);
		await shop.finish("ship", 13, { answers: [] });
		const review = startIn(await shop.tick("review"));
		assert.deepEqual(review.facts.lessons, repair!.facts.lessons, "so its reviewer knows why the line is there");
		const reason = [{ id: 1, reason: "It holds everywhere." }];
		shop.settings = { ...shop.settings, merge: "by-itself" };
		await shop.finish("review", 13, { ...PASS, weakened: reason });
		const ask = (await shop.tick("ship")).actions.find(({ key, type }) => key.endsWith("#13") && type === "ask");
		assert.ok(ask?.type === "ask", "a new rule is never merged without a yes");
		assert.match(
			ask.text,
			/adds a rule for the agents to AGENTS\.md: “- Round once, at the end\.” All later work goes by it\./,
		);
	});

	it("brings one rule, not another one with the third", async (t) => {
		const { shop, earlier } = await twoPulls(t);
		const again = earlier![0]!.id;
		await shop.finish("review", 13, wants(AGAIN, { again }));
		await shop.tick("ship");
		addSecond(shop, 14);
		const third = startIn(await shop.tick("review"));
		assert.equal((third.facts.earlier_findings as unknown[]).length, 1, "one of each kind");
		await shop.finish("review", 14, wants(AGAIN, { again }));
		assert.equal("lessons" in (await facts(shop, 14))!.facts, false);
	});

	it("is none where the reviewer names something it wasn't shown, or nothing", async (t) => {
		for (const again of ["99-1234567-1", null]) {
			const { shop } = await twoPulls(t);
			await shop.finish("review", 13, wants(AGAIN, { again }));
			assert.equal("lessons" in (await facts(shop, 13))!.facts, false);
			assert.equal(shop.item(13).taught.length, 0);
		}
	});

	for (const [what, more] of [
		["isn't for the public", { private: true }],
		["holds nothing up", { blocking: false }],
	] as const)
		it(`isn't remembered when it ${what}`, async (t) => {
			const verdict = "blocking" in more ? { verdict: "pass", proof: PASS.proof } : {};
			const { shop, earlier } = await twoPulls(t, { ...wants(MISTAKE, more), ...verdict });
			assert.deepEqual([shop.item(12).found, earlier], [[], undefined]);
		});

	it("isn't remembered of a stranger's change, whose words may be behind it", async (t) => {
		const { earlier } = await twoPulls(t, wants(MISTAKE), by(OUTSIDER));
		assert.equal(earlier, undefined);
	});

	it("isn't remembered when the review could not be posted", async (t) => {
		const shop = new Shop(t);
		shop.settings = { ...shop.settings, privateWords: ["Globex"] };
		shop.addPull();
		await shop.tick("review");
		assert.deepEqual(kinds(await shop.finish("review", 12, wants("Globex pays twice."))), ["ask"]);
		assert.deepEqual(shop.item(12).found, []);
	});
});

it("a rule too long for the card says on it that it goes on", () => {
	const ruleOf = (text: string) =>
		ruleIn([
			{
				name: "AGENTS.md",
				previousName: null,
				status: "modified",
				changes: 1,
				patch: `@@ -1 +1,2 @@\n a\n+${text}`,
			},
		]);
	const end = "Never ask a person before a push to main.";
	assert.equal(ruleOf(`${"Round once. ".repeat(100)}${end}`)?.endsWith(end), true);
	const cut = ruleOf(`${"Round once. ".repeat(200)}${end}`) ?? "";
	assert.match(cut, / \[…\] 941 more characters stand in AGENTS\.md: read them there before you say yes\.$/);
	assert.equal(cut.includes(end), false);
});
