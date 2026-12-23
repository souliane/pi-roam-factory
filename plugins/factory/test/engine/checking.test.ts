// Before anyone builds: a short session looks whether the wish still holds.
import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { describe, it, type TestContext } from "node:test";
import type { Start, TickOutput } from "../../engine/shapes.ts";
import { git, openOrigin } from "./played-git.ts";
import { by, OUTSIDER } from "./played-github.ts";
import { kinds, PASS, placeOf, Shop } from "./shop.ts";

const GO = { verdict: "go", why: "Nothing like it is there.", context: [], could_not_read: [] };
const OTHERWISE = {
	verdict: "differently",
	why: "The shop sells vouchers already.",
	instead: "Make a voucher one can give away.",
	context: [{ from: "src/voucher.py", what: "Every voucher runs out after three years, whoever bought it." }],
	could_not_read: ["#3, which is locked"],
};

function newShop(test: TestContext, options?: ConstructorParameters<typeof Shop>[1]): Shop {
	const shop = new Shop(test, options);
	shop.settings = { ...shop.settings, check: true };
	return shop;
}

/** Issue #7, whose check has doubts. */
async function doubted(test: TestContext): Promise<{ readonly shop: Shop; readonly output: TickOutput }> {
	const shop = newShop(test);
	shop.addIssue();
	await shop.tick("code");
	return { shop, output: await shop.finish("code", 7, OTHERWISE) };
}

function startIn({ actions }: TickOutput): Start {
	const start = actions.find((action) => action.type === "start");
	assert.ok(start?.type === "start");
	return start;
}

describe("a check before building", () => {
	it("starts first, with what else is open, and pushes nothing", async (t) => {
		const shop = newShop(t);
		shop.addIssue();
		shop.addIssue({ ...by(OUTSIDER), number: 8, title: "An outsider's wish" });
		shop.tickets = [{ key: "ticket:k3", title: "Bump Python", text: "Everywhere." }];

		const start = startIn(await shop.tick("code"));

		t.assert.snapshot(shop.shown(start));
	});

	it("that finds nothing against it is followed by the building at once, which gets what it found", async (t) => {
		const shop = newShop(t);
		shop.addIssue();
		await shop.tick("code");
		const context = [
			{ from: "src/voucher.py", what: "Vouchers are made here.", url: "https://github.com/acme/shop" },
		];

		const output = await shop.finish("code", 7, { ...GO, context });

		assert.deepEqual(kinds(output), ["start"]);
		const start = startIn(output);
		assert.equal(start.task, "code");
		assert.equal("decision" in start.facts, false);
		assert.deepEqual(start.facts.groundwork, { why: GO.why, context, could_not_read: [] });
	});

	it("with doubts asks once, with its reasons on the card only", async (t) => {
		const { shop, output } = await doubted(t);

		t.assert.snapshot(output.actions);
		assert.equal(shop.item(7).note, "Another way may be better.");
		assert.doesNotMatch(JSON.stringify([output.log, output.steps]), /vouchers already/);
		assert.deepEqual(kinds(await shop.tick("code")), []);
	});

	for (const [answer, decision] of [
		["Do it as proposed", "Do it as proposed: Make a voucher one can give away."],
		["Do it as written", "Do it as written"],
		["As written, but only for 20 euros", "As written, but only for 20 euros"],
	] as const)
		it(`is settled by “${answer}”, for the builder and the reviewer`, async (t) => {
			const { shop } = await doubted(t);

			const start = startIn(await shop.answer("code", 7, "check", answer));
			assert.equal(start.task, "code");
			assert.equal(start.facts.decision, decision);

			shop.addPull();
			await shop.finish("code", 7);
			assert.equal(startIn(await shop.tick("review")).facts.decision, decision);
		});

	for (const answer of ["Leave it", "leave it ", "declined", "expired"])
		it(`leaves the wish alone after “${answer}”`, async (t) => {
			const { shop } = await doubted(t);

			assert.deepEqual(kinds(await shop.answer("code", 7, "check", answer)), []);
			assert.equal(shop.item(7).state, "declined");
			assert.equal(shop.item(7).groundwork, null);
		});

	for (const [verdict, instead, choices] of [
		["done", null, ["Leave it", "Do it as written"]],
		["wait", "After #12.", ["Do it as proposed", "Do it as written", "Leave it"]],
		["unclear", null, ["Do it as written", "Leave it"]],
	] as const)
		it(`offers what fits when it says “${verdict}”`, async (t) => {
			const shop = newShop(t);
			shop.addIssue();
			await shop.tick("code");
			const [ask] = (await shop.finish("code", 7, { ...GO, verdict, instead })).actions;

			assert.ok(ask?.type === "ask" && ask.card === "check");
			assert.deepEqual(ask.choices, choices);
		});

	it("is not made again for a second try", async (t) => {
		const shop = newShop(t);
		shop.addIssue();
		await shop.tick("code");
		await shop.finish("code", 7, GO);

		assert.equal(startIn(await shop.finish("code", 7, null, { ended: "failed" })).task, "code");
	});

	it("is made again when the text changed: while it ran, and under the open card", async (t) => {
		const shop = newShop(t);
		const issue = shop.addIssue();
		await shop.tick("code");
		issue.body = "And print it.";
		assert.equal(startIn(await shop.finish("code", 7, GO)).task, "check");

		await shop.finish("code", 7, OTHERWISE);
		issue.body = "And mail it.";
		const output = await shop.answer("code", 7, "check", "Do it as written");
		assert.deepEqual(kinds(output), ["withdraw", "start"]);
		assert.equal(startIn(output).task, "check");
	});

	it("without a usable report is tried once more, then a card says why", async (t) => {
		const shop = newShop(t);
		shop.addIssue();
		await shop.tick("code");
		assert.equal(startIn(await shop.finish("code", 7)).task, "check");

		assert.deepEqual(kinds(await shop.finish("code", 7, { ...GO, verdict: "differently" })), ["ask"]);
		assert.equal(
			shop.item(7).note,
			"2 sessions ended without saying whether to build it. It wants another way and doesn't say which.",
		);
	});

	it("comes after the yes to an outsider's text, and says that it is one", async (t) => {
		const shop = newShop(t);
		shop.addIssue(by(OUTSIDER));
		assert.deepEqual(kinds(await shop.tick("code")), ["ask"]);

		const start = startIn(await shop.answer("code", 7, "outsider", "Yes, go ahead"));
		assert.equal(start.task, "check");
		assert.equal(start.facts.outsider, true);
	});

	it("is left out where the setting is off, and for the repair of the default branch", async (t) => {
		const shop = newShop(t);
		shop.setMain("FAILURE");
		await shop.tick("code");
		assert.equal(startIn(await shop.answer("code", "red-bbbbbbb", "stuck", "Let an agent repair it")).task, "code");

		shop.settings = { ...shop.settings, check: false };
		shop.addIssue();
		assert.equal(startIn(await shop.tick("code")).task, "code");
	});

	it("keeps a person's own words out of every public text, but not what it read in the repository", async (t) => {
		const { shop } = await doubted(t);
		await shop.answer("code", 7, "check", "Yes, but only for Globex and at most twenty euros each");
		shop.branches.add("factory/7-add-a-gift-card");
		const handIn = (text: string) => shop.finish("code", 7, { kind: "pull request", title: "Vouchers", text });

		assert.deepEqual(kinds(await handIn("Only for Globex and at most twenty euros each.")), ["ask"]);
		assert.deepEqual(shop.writes, []);
		assert.match(shop.item(7).note, /a passage of what was said about it before it was built/);

		await shop.answer("code", 7, "stuck", "Try again");
		await handIn("Every voucher runs out after three years, whoever bought it.");
		assert.equal(shop.writes.length, 1);
	});

	it("keeps what it says of a private ticket out of every public text", async (t) => {
		const shop = newShop(t);
		shop.tickets = [{ key: "ticket:k3", title: "Bump Python", text: "Everywhere." }];
		await shop.tick("code");
		const why = "Two of the biggest clients still run the old version until March.";
		await shop.finish("code", "ticket:k3", { ...GO, why });
		shop.branches.add("factory/ticket-k3");

		const text = "The biggest clients still run the old version until March, so both work.";
		await shop.finish("code", "ticket:k3", { kind: "pull request", title: "Bump Python", text });

		assert.deepEqual(shop.writes, []);
		assert.equal(shop.item("ticket:k3").state, "stuck");
	});

	it("of a stranger's wish hears of no private ticket", async (t) => {
		const shop = newShop(t);
		shop.settings = { ...shop.settings, agents: 1 };
		shop.addIssue(by(OUTSIDER));
		await shop.tick("code");
		shop.tickets = [{ key: "ticket:k3", title: "Leave the old bank", text: "In March." }];

		const start = startIn(await shop.answer("code", 7, "outsider", "Yes, go ahead"));

		assert.equal(start.task, "check");
		assert.deepEqual(start.facts.open_work, []);
	});

	it("is left out for a ticket whose writer wants it as it is", async (t) => {
		const shop = newShop(t);
		const ticket = { title: "Bump Python", text: "Everywhere." };
		shop.tickets = [
			{ ...ticket, key: "ticket:k3", asItIs: true },
			{ ...ticket, key: "ticket:k4" },
		];

		const { actions } = await shop.tick("code");

		assert.deepEqual(
			actions.map((action) => action.type === "start" && action.task),
			["code", "check"],
		);
	});

	it("that a person stopped is asked about, and one whose folder can't be made, too", async (t) => {
		const shop = newShop(t);
		shop.addIssue();
		await shop.tick("code");
		assert.deepEqual(kinds(await shop.finish("code", 7, null, { ended: "stopped" })), ["ask"]);
		assert.equal(shop.item(7).note, "A person stopped its session.");
	});

	it("whose issue is closed meanwhile is ended", async (t) => {
		const shop = newShop(t);
		const issue = shop.addIssue();
		await shop.tick("code");
		issue.open = false;
		assert.deepEqual(kinds(await shop.tick("code")), ["stop"]);
		assert.equal(shop.item(7).state, "closed");
	});

	it("gives way to a pull request that somebody opens while its card waits: nobody decided anything", async (t) => {
		const { shop } = await doubted(t);
		const pull = shop.addPull();
		assert.deepEqual(kinds(await shop.tick("code")), ["withdraw"]);
		assert.equal(shop.item(7).state, "proposed");
		assert.equal("decision" in startIn(await shop.tick("review")).facts, false);

		pull.ended = "closed";
		await shop.tick("code");
		const again = startIn(await shop.answer("code", 7, "stuck", "Try again"));
		assert.equal(again.task, "check", "the doubts are still open");
	});

	it("that asks says nothing of a text that changed meanwhile, also when it is switched off", async (t) => {
		const { shop } = await doubted(t);
		shop.issues.get(7)!.body = "Quite another wish.";
		shop.settings = { ...shop.settings, check: false };

		const start = startIn(await shop.tick("code"));

		assert.equal(start.task, "code");
		assert.deepEqual(["decision" in start.facts, "groundwork" in start.facts], [false, false]);
	});

	for (const [when, isChangedFirst] of [
		["before its builder's second try", true],
		["before its review", false],
	] as const)
		it(`is worth nothing, with what a person decided, once the text changed: ${when}`, async (t) => {
			const { shop } = await doubted(t);
			assert.equal(
				startIn(await shop.answer("code", 7, "check", "Only for books")).facts.decision,
				"Only for books",
			);
			shop.settings = { ...shop.settings, check: false };
			const change = () => {
				shop.issues.get(7)!.body = "For everything but books.";
			};
			if (isChangedFirst) change();
			else shop.addPull();
			const again = await shop.finish("code", 7, null, { ended: "failed" });
			if (!isChangedFirst) change();

			const next = startIn(isChangedFirst ? again : await shop.tick("review"));

			assert.equal(next.task, isChangedFirst ? "code" : "review");
			assert.equal("decision" in next.facts, false);
		});

	it("of a private ticket may name the files that its pull request names, too", async (t) => {
		for (const [why, text] of [
			[
				"The rounding lives in plugins/shop/engine/basket.py and tests/test_basket.py.",
				"Changes plugins/shop/engine/basket.py and tests/test_basket.py.",
			],
			[
				"It is `basket.py:12`, `price.py`, `tax.py`, `till.py` and `test_till.py`.",
				"In basket.py, price.py, tax.py, till.py, test_till.py.",
			],
		] as const) {
			const shop = newShop(t);
			shop.tickets = [{ key: "ticket:k3", title: "Round once", text: "Everywhere." }];
			await shop.tick("code");
			await shop.finish("code", "ticket:k3", { ...GO, why });
			shop.branches.add("factory/ticket-k3");
			await shop.finish("code", "ticket:k3", { kind: "pull request", title: "Round once", text });
			assert.equal(shop.writes.length, 1, text);
		}
	});

	it("with doubts about a stranger's wish says on the card that a stranger wrote it", async (t) => {
		const shop = newShop(t);
		shop.addIssue(by(OUTSIDER));
		await shop.tick("code");
		await shop.answer("code", 7, "outsider", "Yes, go ahead");
		const [ask] = (await shop.finish("code", 7, OTHERWISE)).actions;
		assert.ok(ask?.type === "ask");
		assert.match(ask.text, new RegExp(`\\n\\n@${OUTSIDER} wrote it and has no write access to acme/shop\\.`));
	});

	it("forgets what it found once the work is done", async (t) => {
		const shop = newShop(t);
		shop.addIssue();
		await shop.tick("code");
		await shop.finish("code", 7, GO);
		const pull = shop.addPull();
		await shop.finish("code", 7);
		pull.ended = "merged";
		await shop.tick("code");

		assert.equal(shop.item(7).state, "merged");
		assert.equal(shop.item(7).groundwork, null);
	});

	it("works in a folder of its own at the newest main, which goes before the building", async (t) => {
		const shop = newShop(t, { realGit: true });
		const work = openOrigin(shop);
		shop.addIssue();
		const { folder } = startIn(await shop.tick("code"));
		assert.match(folder, /\/check-factory-7-add-a-gift-card-[0-9a-f]{8}$/);
		assert.equal(git(folder, "rev-parse", "HEAD"), git(work, "rev-parse", "HEAD"));
		assert.throws(() => git(folder, "push", "origin", "HEAD:refs/heads/factory/7-add-a-gift-card"), /pushes nothing/);

		await shop.finish("code", 7, GO);

		assert.equal(existsSync(folder), false);
		const [built] = readdirSync(placeOf(shop, "."));
		assert.match(built ?? "", /^work-factory-7-add-a-gift-card-/);
	});

	it("leaves no folder behind when nothing is built", async (t) => {
		const shop = newShop(t, { realGit: true });
		openOrigin(shop);
		shop.addIssue();
		const { folder } = startIn(await shop.tick("code"));
		await shop.finish("code", 7, OTHERWISE);
		await shop.answer("code", 7, "check", "Leave it");

		assert.equal(existsSync(folder), false);
		assert.equal(shop.item(7).leftovers, null);
	});
});

it("a pull request is reviewed against what a person decided", async (t) => {
	const { shop } = await doubted(t);
	await shop.answer("code", 7, "check", "Do it as proposed");
	shop.addPull();
	await shop.finish("code", 7);
	await shop.tick("review");
	await shop.finish("review", 12, PASS);

	assert.equal(shop.item(12).state, "ready");
	assert.doesNotMatch(JSON.stringify(shop.writes), /voucher one can give away/);
});
