// A change of files that the repository names in .factory/look-twice: once its review passed, a further agent looks for mistakes with security and money.
import assert from "node:assert/strict";
import { describe, it, type TestContext } from "node:test";
import { sensitiveIn } from "../../engine/sensitive.ts";
import type { Start, TickOutput } from "../../engine/shapes.ts";
import type { ChangedFile } from "../../engine/weakened.ts";
import { by, OUTSIDER, type PlayedPull } from "./played-github.ts";
import { nameForASecondLook } from "./samples.ts";
import { CHANGES, kinds, PASS, Shop } from "./shop.ts";

/** Put together here, so that nobody takes this file for a leak. */
const TOKEN = `ghp_${"a1B2".repeat(9)}`;
const WELL = { verdict: "pass", summary: "Nobody can pay less than the price.", findings: [] };
const TWICE = { text: "Two clicks pay the voucher out twice.", blocking: true, file: "src/pay/voucher.py" };
const BAD = { verdict: "changes", summary: "A voucher counts twice.", findings: [TWICE] };

async function passedOnce(test: TestContext, change: Partial<PlayedPull> = {}, report: object = PASS) {
	const shop = new Shop(test);
	nameForASecondLook(shop, "src/pay\n");
	const pull = shop.addPull(change);
	shop.files.set(12, ["src/pay/voucher.py", "src/cart.py"].map(changed));
	await shop.tick("review");
	const passed = await shop.finish("review", 12, { ...report });
	return { shop, pull, passed };
}

function changed(filename: string) {
	return { filename, status: "modified", changes: 2, patch: "@@ -1 +1 @@\n-a\n+b" };
}

function startIn({ actions }: TickOutput): Start {
	const start = actions.find((action) => action.type === "start");
	assert.ok(start?.type === "start", JSON.stringify(actions));
	return start;
}

describe("a second look", () => {
	it("comes after a review that passed, and only when it passes too the merge is asked for", async (t) => {
		const { shop, pull, passed } = await passedOnce(t);
		assert.deepEqual([kinds(passed), shop.item(12).state], [[], "found"]);
		assert.deepEqual(kinds(await shop.tick("ship")), [], "it isn't ready yet");

		const start = startIn(await shop.tick("review"));
		assert.deepEqual([start.task, start.branch, start.head], ["second", null, pull.headRefOid]);
		assert.deepEqual(start.facts.sensitive, ["src/pay/voucher.py"]);
		assert.match(start.title, /^Look again at #12/);
		assert.match(shop.item(12).note, /security and money alone/);

		await shop.finish("review", 12, WELL);
		assert.equal(shop.item(12).state, "ready");
		assert.match(
			String(shop.writes.at(-1)?.body),
			/^\*\*A second look of the factory at 1111111, for security and money alone: nothing to change\.\*\*/,
		);
		assert.doesNotMatch(String(shop.writes.at(-1)?.body), /What was asked|own checks/);
		const [ask] = (await shop.tick("ship")).actions;
		assert.ok(ask?.type === "ask");
		assert.match(
			ask.text,
			/It changes files you marked: src\/pay\/voucher\.py\. A second agent looked .* and found none\./,
		);
	});

	it("isn't made where no marked file changes, or the first review wants changes", async (t) => {
		const plain = new Shop(t);
		plain.addPull();
		await plain.tick("review");
		await plain.finish("review", 12, PASS);
		assert.equal(plain.item(12).state, "ready");

		const { shop } = await passedOnce(t, {}, CHANGES);
		assert.equal(shop.item(12).state, "findings");
	});

	it("that finds something sends it to repair, and the new commit is reviewed from the beginning", async (t) => {
		const { shop, pull } = await passedOnce(t);
		await shop.tick("review");
		await shop.finish("review", 12, BAD);
		assert.equal(shop.item(12).state, "findings");
		assert.equal(startIn(await shop.tick("ship")).task, "ship");
		shop.push(pull);
		await shop.finish("ship", 12, { answers: [] });

		assert.equal(startIn(await shop.tick("review")).task, "review");
	});

	it("alone is made again after a repair that only answered: the first review holds for that commit", async (t) => {
		const { shop, pull } = await passedOnce(t);
		await shop.tick("review");
		await shop.finish("review", 12, BAD);
		await shop.tick("ship");
		await shop.finish("ship", 12, { answers: [{ thread: null, text: "The till takes each voucher once." }] });
		assert.equal(pull.headRefOid, shop.item(12).passedHead);

		assert.equal(startIn(await shop.tick("review")).task, "second");
	});

	it("without a verdict is tried once more by itself, then it steps aside", async (t) => {
		const { shop } = await passedOnce(t);
		await shop.tick("review");
		assert.equal(startIn(await shop.finish("review", 12, null, { ended: "failed" })).task, "second");
		assert.deepEqual((await shop.finish("review", 12, { ...WELL, findings: [TWICE] })).actions, []);
		assert.match(
			shop.item(12).note,
			/2 sessions ended without a verdict\. The review passed it though something it found holds it up\./,
		);
	});

	it("is thrown away when a commit came meanwhile", async (t) => {
		const { shop, pull } = await passedOnce(t);
		await shop.tick("review");
		shop.push(pull);
		const posted = shop.writes.length;
		assert.equal(startIn(await shop.finish("review", 12, WELL)).task, "review");
		assert.equal(shop.writes.length, posted);
	});

	it("keeps what the first review told the owner alone, and adds its own", async (t) => {
		const told = (text: string) => ({ findings: [{ text, blocking: false, private: true }] });
		const { shop } = await passedOnce(t, {}, { ...PASS, ...told("The old till has a hole.") });
		assert.equal(startIn(await shop.tick("review")).task, "second");
		await shop.finish("review", 12, null, { ended: "failed" });
		await shop.finish("review", 12, { ...WELL, ...told("So has the new one.") });
		assert.equal(shop.item(12).told, "The old till has a hole.\n\nSo has the new one.");
	});

	it("that finds a key that got out tells it on a card only, and any other weakness goes to repair", async (t) => {
		const { shop } = await passedOnce(t);
		await shop.tick("review");
		const secret = { ...TWICE, text: `${TWICE.text} The log prints its secret key.`, private: true };
		const [ask] = (await shop.finish("review", 12, { ...BAD, summary: "One thing.", findings: [secret] })).actions;
		assert.ok(ask?.type === "ask" && ask.text.includes(TWICE.text));
		assert.doesNotMatch(JSON.stringify(shop.writes), /pay the voucher out twice/);

		const { shop: other } = await passedOnce(t);
		await other.tick("review");
		await other.finish("review", 12, { ...BAD, findings: [{ ...TWICE, private: true, key_got_out: false }] });
		assert.equal(other.item(12).state, "findings");
		assert.match(JSON.stringify(other.writes), /pay the voucher out twice/);
	});

	it("never follows a first review that could not be posted: a card says why, and it is reviewed again", async (t) => {
		const { shop } = await passedOnce(t);
		await shop.tick("review");
		await shop.finish("review", 12, WELL);
		assert.equal(shop.writes.length, 2);

		const other = new Shop(t);
		nameForASecondLook(other, "src/pay\n");
		other.settings = { ...other.settings, merge: "by-itself" };
		other.addPull();
		other.files.set(12, [changed("src/pay/voucher.py")]);
		await other.tick("review");
		const [ask] = (await other.finish("review", 12, { ...PASS, summary: `It takes ${TOKEN}.` })).actions;
		assert.ok(ask?.type === "ask");
		assert.match(ask.text, /isn't posted: it holds something that looks like a secret/);
		assert.deepEqual([other.item(12).state, other.item(12).passedHead], ["stuck", null]);

		assert.equal(startIn(await other.answer("review", 12, "stuck", "Try again")).task, "review");
	});

	it("isn't made of a stranger's change, which is only read and never merged", async (t) => {
		const shop = new Shop(t);
		nameForASecondLook(shop, "src/pay\n");
		shop.addPull(by(OUTSIDER));
		shop.files.set(12, [changed("src/pay/voucher.py")]);
		await shop.tick("review");
		await shop.answer("review", 12, "outsider", "Yes, go ahead");
		await shop.finish("review", 12, { ...PASS, proof: [] });
		assert.equal(shop.item(12).state, "ready");
	});
});

it("knows a marked file by its folder, its kind or its name, also when it moved away", () => {
	const file = (name: string, previousName: string | null = null): ChangedFile => ({
		name,
		previousName,
		status: "modified",
		changes: 1,
		patch: null,
	});
	for (const [pattern, name, isMarked] of [
		["src/pay", "src/pay/till/drawer.py", true],
		["./src/pay/", "src/pay/till.py", true],
		["src/pay", "src/payment.py", false],
		["src/pay", "old/src/pay/till.py", false],
		["src/pay", "src/pay/.env", true],
		["src/pay", "src/pay/deep/.secret/x.ts", true],
		["src/Pay", "src/pay/till.py", true],
		["src/pay", "SRC/PAY.PY", false],
		["*.sql", "db/2026/.old/prices.SQL", true],
		["*.sql", "prices.sqlite", false],
		["src\\pay", "src/pay/till.py", true],
		["auth.py", "src/auth.py", true],
		["auth.py", "src/oauth.py", false],
		["pay", "src/pay/till.py", true],
		["src/**/auth.py", "src/shop/web/auth.py", true],
		["src/**/auth.py", "src/auth.py", true],
		["src/*/auth.py", "src/shop/web/auth.py", false],
		["src/pay**", "src/payments/till.py", true],
		["app/[id]/pay.ts", "app/[id]/pay.ts", true],
		["app/[id]", "app/[id]/pay.ts", true],
		["app/(shop)/+page.ts", "app/(shop)/+page.ts", true],
		["src/pay{a}.ts", "src/pay{a}.ts", true],
		["src/a*b.py", "src/a*b.py", true],
		["src/**", "src/a/b.py", true],
		["**/pay", "a/b/pay/c.py", true],
		["**", "anything.py", true],
		["a*a", "a", false],
		["*ab*ab", "ab", false],
		["*ab*ab", "xabyab", true],
		["*a*b*", "b/a.py", false],
		["src/**/x/**/y.py", "src/x/1/x/2/y.py", true],
		["src/**/x/**/y.py", "src/1/2/y.py", false],
		["src/*/", "src/pay/till.py", true],
		["src/pay.py/*", "src/pay.py", false],
		["", "anything.py", false],
	] as const)
		assert.equal(sensitiveIn([file(name)], [pattern]).length === 1, isMarked, `${pattern}: ${name}`);
	assert.deepEqual(sensitiveIn([file("lib/till.py", "src/pay/till.py")], ["src/pay"]), ["lib/till.py"]);
	const many = Array.from({ length: 3000 }, (_, at) => file(`docs/${at}.md`));
	assert.equal(sensitiveIn(many, ["src/pay"]).length, 1, "GitHub lists no more, so nobody knows");
	assert.equal(sensitiveIn(many, []).length, 0);
});

it("takes no longer for a line full of stars", () => {
	const name = `${"a/".repeat(60)}${"a".repeat(200)}`;
	const files = Array.from(
		{ length: 2999 },
		(): ChangedFile => ({ name, previousName: null, status: "modified", changes: 1, patch: null }),
	);
	// Its own time, not the clock's: a busy machine makes it wait.
	const began = process.cpuUsage();
	assert.equal(sensitiveIn(files, ["**/*a*a*a*a*a*a*a*a*a*a*a*b", `${"**/".repeat(50)}b`]).length, 0);
	assert.ok(process.cpuUsage(began).user < 10_000_000);
});
