// The line of finished work in a private repository: one pull request of the factory's is on its way at a time.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { OurShop } from "./our-shop.ts";
import { COLLEAGUE, HEAD_2, OUTSIDER, OWNER, said } from "./played-github.ts";
import { BUILT } from "./public-shop.ts";
import { nameForASecondLook } from "./samples.ts";
import { CHANGES, kinds, PASS, startOf } from "./shop.ts";

const ANSWERED = "It waits for them.\n\n<!-- factory:answer -->";

const statesOf = (shop: OurShop) => [7, 8, 9].map((number) => shop.item(number).state);

/** #12 gets the card “Merge?”, and no repository rule is in its way. */
async function isAsked(shop: OurShop): Promise<void> {
	shop.setChecks(shop.newest, "SUCCESS");
	await shop.tick("review");
	await shop.tick("ship");
	assert.equal(shop.item(12).state, "asked-to-merge");
}

/** What a person only has to let in, by what it is. */
const AT_THE_DOOR: Readonly<Record<string, (shop: OurShop) => unknown>> = {
	"is a draft": (shop) => {
		shop.newest.isDraft = true;
		shop.newest.mergeStateStatus = "DRAFT";
	},
	"needs somebody's approval": (shop) => {
		shop.newest.reviewDecision = "REVIEW_REQUIRED";
		shop.newest.mergeStateStatus = "BLOCKED";
	},
	"has the card “Merge?” open": isAsked,
};

/** Three are finished, and none is on GitHub. */
async function threeWait(shop: OurShop): Promise<void> {
	shop.loopsOn = ["code", "review"];
	await shop.passes(7, "Add a gift card");
	await shop.passes(8, "Round the total");
	await shop.passes(9, "Name the tax");
}

describe("finished work in a private repository", () => {
	it("waits while one of the factory's is on its way, says so, and then goes out together", async (t) => {
		const shop = new OurShop(t);
		await shop.passes(7, "Add a gift card");
		await shop.passes(8, "Round the total");
		await shop.passes(9, "Name the tax");
		assert.deepEqual(statesOf(shop), ["proposed", "ready", "ready"]);
		assert.match(shop.item(8).note, /One pull request is open at a time: #12 goes before it\./);
		assert.equal(shop.sent.length, 1);

		shop.newest.ended = "merged";
		await shop.tick("review");
		await shop.tick("ship");
		assert.deepEqual(statesOf(shop), ["merged", "proposed", "proposed"]);
		assert.deepEqual([shop.pulls.size, shop.sent.length], [2, 2]);
		const { title, body, headRefName } = shop.newest;
		assert.deepEqual([title, headRefName.startsWith("factory/landing-")], ["Name the tax (and 1 more)", true]);
		for (const word of ["## Round the total", "## Name the tax", "Closes #8", "Closes #9"])
			assert.ok(body.includes(word));

		await shop.tick("review");
		shop.newest.ended = "merged";
		await shop.tick("ship");
		assert.deepEqual(statesOf(shop), ["merged", "merged", "merged"]);
	});

	it("isn't reviewed a second time, and is merged so that each stays a commit of its own", async (t) => {
		const shop = new OurShop(t);
		shop.settings = { ...shop.settings, merge: "by-itself" };
		shop.loopsOn = ["code", "review"];
		await shop.passes(8, "Round the total");
		await shop.passes(9, "Name the tax");
		await shop.tick("ship");
		shop.setChecks(shop.newest, "SUCCESS");
		assert.deepEqual(kinds(await shop.tick("review")), []);
		await shop.tick("ship");

		const merge = shop.writes.find(({ path }) => String(path).endsWith("/merge"));
		assert.deepEqual([merge?.merge_method, merge?.sha], ["merge", shop.sent.at(-1)]);
		assert.deepEqual([shop.item(8).state, shop.item(9).state], ["merged", "merged"]);
	});

	const STANDING: Readonly<Record<string, (shop: OurShop) => unknown>> = {
		"is on hold": (shop) => {
			shop.onHold = ["acme/shop#12"];
		},
		"has an agent that asked a person something": async (shop) => {
			shop.push(shop.newest, "3".repeat(40));
			await shop.tick("review");
			assert.deepEqual([shop.item(12).state, shop.item(8).state], ["reviewing", "ready"], "until then it waits");
			shop.room = { asking: ["acme/shop#12"] };
		},
		"passed, but for a comment that its writer has to resolve": async (shop) => {
			await shop.tick("ship");
			assert.deepEqual([shop.item(12).state, shop.item(8).state], ["ready", "ready"], "until then it waits");
			shop.comment(shop.newest, OWNER, "Merge this once the prices are in.");
			shop.comment(shop.newest, OWNER, ANSWERED);
		},
		"is through its review, and on which a person asked for changes": async (shop) => {
			await shop.tick("ship");
			// Of an older commit: a repair has done it, and they haven't said so.
			shop.newest.latestOpinionatedReviews.nodes.push(said(COLLEAGUE, "CHANGES_REQUESTED", { head: HEAD_2 }));
		},
		"is held back by a rule though its checks are green": async (shop) => {
			await shop.tick("ship");
			shop.setChecks(shop.newest, "SUCCESS");
			shop.newest.mergeStateStatus = "BLOCKED";
		},
		"waits for a review while Reviewing is switched off": (shop) => {
			shop.push(shop.newest, "3".repeat(40));
			shop.setChecks(shop.newest, "PENDING");
			shop.loopsOn = ["code", "ship"];
		},
		"is a draft that is on hold": (shop) => {
			shop.newest.isDraft = true;
			shop.onHold = ["acme/shop#12"];
		},
		"is a draft whose agent asked a person something": (shop) => {
			shop.newest.isDraft = true;
			shop.room = { asking: ["acme/shop#12"] };
		},
		"needs an approval, and waits for a comment that its writer has to resolve": async (shop) => {
			await shop.tick("ship");
			shop.newest.reviewDecision = "REVIEW_REQUIRED";
			shop.comment(shop.newest, OWNER, "Merge this once the prices are in.");
			shop.comment(shop.newest, OWNER, ANSWERED);
		},
		"got no further for hours": (shop) => {
			shop.minutesATick = 7 * 60;
		},
	};
	for (const [why, stand] of Object.entries(STANDING))
		it(`doesn't wait for one that ${why}`, async (t) => {
			const shop = new OurShop(t);
			await shop.passes(7, "Add a gift card");
			await shop.passes(8, "Round the total");
			await stand(shop);
			await shop.tick("ship");
			assert.deepEqual([shop.item(8).state, shop.pulls.size], ["proposed", 2]);
		});

	it("doesn't wait for a “Merge?” about that one change, while the factory merges by itself", async (t) => {
		const shop = new OurShop(t);
		shop.settings = { ...shop.settings, merge: "by-itself" };
		await shop.passes(7, "Add a gift card");
		await shop.passes(8, "Round the total");
		shop.items = shop.items.map((item) => (item.number === 12 ? { ...item, weakened: ["A test is gone."] } : item));
		await isAsked(shop);
		assert.deepEqual([shop.item(8).state, shop.pulls.size], ["proposed", 2]);
	});

	for (const [why, stand] of Object.entries(AT_THE_DOOR))
		it(`waits however long for one that ${why}, and then goes out together`, async (t) => {
			const shop = new OurShop(t);
			await shop.passes(7, "Add a gift card");
			await shop.passes(8, "Round the total");
			await shop.passes(9, "Name the tax");
			await stand(shop);
			shop.minutesATick = 24 * 60;
			for (const _day of [1, 2, 3]) await shop.tick("ship");
			assert.deepEqual([statesOf(shop).slice(1), shop.pulls.size], [["ready", "ready"], 1]);
			assert.match(shop.item(8).note, /One pull request is open at a time: #12 goes before it\./);

			shop.newest.ended = "merged";
			await shop.tick("review");
			await shop.tick("ship");
			assert.deepEqual([statesOf(shop), shop.pulls.size], [["merged", "proposed", "proposed"], 2]);
			assert.equal(shop.newest.title, "Name the tax (and 1 more)");
		});

	it("is merged as ever once the comment is resolved, though another one went out by then, each once", async (t) => {
		const shop = new OurShop(t);
		shop.settings = { ...shop.settings, merge: "by-itself" };
		await shop.passes(7, "Add a gift card");
		await shop.passes(8, "Round the total");
		const first = shop.newest;
		await shop.tick("ship");
		shop.comment(first, OWNER, "Merge this once the prices are in.");
		shop.comment(first, OWNER, ANSWERED);
		shop.setChecks(first, "SUCCESS");
		await shop.tick("ship");
		assert.deepEqual([shop.pulls.size, first.ended], [2, null], "the next one is out");
		first.reviewThreads.nodes[0]!.isResolved = true;
		shop.setChecks(shop.newest, "SUCCESS");
		await shop.tick("ship");
		await shop.tick("ship");
		const merges = shop.writes.map(({ path }) => String(path)).filter((path) => path.endsWith("/merge"));
		assert.deepEqual(merges, ["repos/acme/shop/pulls/12/merge", "repos/acme/shop/pulls/13/merge"]);
		assert.deepEqual([shop.item(7).state, shop.item(8).state], ["merged", "merged"]);
	});

	it("waits for one just opened that a rule holds back, since its checks haven't begun", async (t) => {
		const shop = new OurShop(t);
		await shop.passes(7, "Add a gift card");
		shop.newest.mergeStateStatus = "BLOCKED";
		shop.setChecks(shop.newest, null);
		await shop.passes(8, "Round the total");
		await shop.tick("ship");
		assert.deepEqual([shop.item(12).state, shop.item(8).state, shop.pulls.size], ["ready", "ready", 1]);
	});

	it("goes back at once to be made to fit, while the one before it is checked", async (t) => {
		const shop = new OurShop(t);
		await shop.passes(7, "Add a gift card");
		await shop.passes(8, "Round the total");
		shop.conflicting = [8];
		await shop.tick("ship");
		assert.equal(shop.open, "factory/7-add-a-gift-card");
		assert.equal(shop.item(8).state, "findings");
		const { facts } = startOf(await shop.tick("ship"));
		assert.match(
			JSON.stringify(facts.findings),
			/conflicts with what goes before it, in src\/cart\.py\. .*`git reset --hard 0{40}`/,
		);

		shop.conflicting = [];
		shop.written = "both";
		await shop.finish("ship", 8, { answers: [] });
		await shop.tick("review");
		await shop.finish("review", 8, PASS);
		assert.deepEqual([shop.item(8).state, shop.pulls.size], ["ready", 1]);
	});

	it("waits for one with a stranger's comment, and passes it while an agent answers one of the owner's", async (t) => {
		const shop = new OurShop(t);
		await shop.passes(7, "Add a gift card");
		await shop.passes(8, "Round the total");
		shop.comment(shop.newest, OUTSIDER, "It is wrong for me, too.", "theirs");
		await shop.tick("ship");
		assert.deepEqual([shop.item(12).state, shop.item(8).state], ["ready", "ready"]);
		shop.comment(shop.newest, OWNER, "Name it “total”.");
		await shop.tick("ship");
		assert.deepEqual([shop.item(12).state, shop.item(8).state], ["fixing", "proposed"]);
	});

	it("goes out while the one before it is repaired, and nothing is made to fit while both are open", async (t) => {
		const shop = new OurShop(t);
		await shop.passes(7, "Add a gift card");
		await shop.passes(8, "Round the total");
		const first = shop.newest;
		shop.setChecks(first, "FAILURE");
		await shop.tick("ship");
		assert.deepEqual([shop.item(12).state, shop.item(8).state, shop.open], ["fixing", "proposed", null]);
		const second = shop.newest;
		shop.conflicting = [9];
		await shop.passes(9, "Name the tax");
		assert.equal(shop.item(9).state, "ready");
		shop.push(first);
		shop.setChecks(first, "PENDING");
		await shop.finish("ship", 12);
		await shop.tick("review");
		await shop.tick("ship");
		assert.deepEqual([shop.item(12).state, shop.item(9).state], ["reviewing", "ready"]);
		await shop.finish("review", 12, PASS);
		await shop.tick("ship");
		assert.deepEqual(
			[shop.item(12).state, shop.item(9).state],
			["ready", "ready"],
			"which of the two goes in first?",
		);

		second.ended = "merged";
		await shop.tick("ship");
		assert.equal(shop.item(9).state, "findings", "now it is made to fit the one that is left");
	});

	it("leaves out what doesn't fit, and the others go", async (t) => {
		const shop = new OurShop(t);
		await threeWait(shop);
		shop.conflicting = [8];
		await shop.tick("ship");
		assert.deepEqual(statesOf(shop), ["proposed", "findings", "proposed"]);
		assert.doesNotMatch(shop.newest.body, /Closes #8/);
	});

	it("is never sent empty: a card says that nothing of it is left", async (t) => {
		const shop = new OurShop(t);
		shop.loopsOn = ["code", "review"];
		await shop.passes(8, "Round the total");
		shop.empty = [8];
		const { actions } = await shop.tick("ship");
		assert.deepEqual([shop.item(8).state, shop.pulls.size], ["stuck", 0]);
		assert.match(JSON.stringify(actions), /It changes nothing any more/);
	});

	it("stays here where its commit holds only a part of its work, and the others go", async (t) => {
		const shop = new OurShop(t);
		await threeWait(shop);
		const { commit } = shop.item(8).unsent!;
		shop.parts = [8];
		await shop.tick("ship");
		assert.deepEqual(statesOf(shop), ["proposed", "aside", "proposed"]);
		assert.match(shop.item(8).note, /^Its commit holds only a part of its work, so it isn't sent\./);
		assert.equal(shop.item(8).unsent?.commit, commit, "nothing of it is lost");
		assert.doesNotMatch(shop.newest.body, /Closes #8/);
	});

	it("goes alone where a person has to look at it", async (t) => {
		const shop = new OurShop(t);
		await threeWait(shop);
		shop.items = shop.items.map((item) => (item.number === 7 ? { ...item, weakened: ["A test is gone."] } : item));
		await shop.tick("ship");
		assert.deepEqual(statesOf(shop), ["proposed", "ready", "ready"]);
	});

	it("goes alone where it changes a file that the repository always asks about", async (t) => {
		const shop = new OurShop(t);
		await threeWait(shop);
		shop.items = shop.items.map((item) => (item.number === 7 ? { ...item, asks: ["It changes `VERSION`."] } : item));
		await shop.tick("ship");
		assert.deepEqual(statesOf(shop), ["proposed", "ready", "ready"]);
	});

	it("goes out together where the repository always asks, and one card is for all of it", async (t) => {
		const shop = new OurShop(t);
		shop.settings = { ...shop.settings, merge: "by-itself" };
		nameForASecondLook(shop, "ask **\n");
		await threeWait(shop);
		await shop.tick("ship");
		assert.deepEqual([statesOf(shop), shop.pulls.size], [["proposed", "proposed", "proposed"], 1]);
		shop.setChecks(shop.newest, "SUCCESS");
		await shop.tick("review");
		assert.deepEqual(kinds(await shop.tick("ship")), ["ask"]);
		assert.deepEqual(shop.item(12).asks, ["**"]);
		await shop.answer("ship", 12, "merge", "Merge");
		assert.deepEqual(statesOf(shop), ["merged", "merged", "merged"]);
	});

	it("waits for a “Merge?” where the repository always asks, as with “Ask me”", async (t) => {
		const shop = new OurShop(t);
		shop.settings = { ...shop.settings, merge: "by-itself" };
		nameForASecondLook(shop, "ask **\n");
		await shop.passes(7, "Add a gift card");
		await shop.passes(8, "Round the total");
		await isAsked(shop);
		assert.deepEqual([shop.item(8).state, shop.pulls.size], ["ready", 1]);
	});

	it("goes alone, on its own branch and just as it is, where its agent had pushed some of it by itself", async (t) => {
		const shop = new OurShop(t);
		await threeWait(shop);
		const pushed = (number: number) => {
			shop.items = shop.items.map((item) =>
				item.number === number && item.unsent !== null
					? { ...item, unsent: { ...item.unsent, before: "b".repeat(40) } }
					: item,
			);
		};
		pushed(8);
		await shop.tick("ship");
		assert.deepEqual(statesOf(shop), ["proposed", "ready", "proposed"]);
		assert.doesNotMatch(shop.newest.body, /Closes #8/);
		shop.setChecks(shop.newest, "PENDING");
		shop.conflicting = [8];
		await shop.tick("ship");
		assert.equal(shop.item(8).state, "ready", "nobody sets it onto the open one");

		shop.newest.ended = "merged";
		await shop.tick("ship");
		await shop.tick("ship");
		assert.deepEqual([shop.item(8).state, shop.newest.headRefName], ["proposed", "factory/8-round-the-total"]);
		assert.equal(shop.sent.at(-1), shop.item(8).sent);
	});

	it("steps aside with all that went with it when GitHub refuses, and nothing of it is lost", async (t) => {
		const shop = new OurShop(t);
		await threeWait(shop);
		shop.no = { kind: "refused", why: "It holds a secret." };
		await shop.tick("ship");
		assert.deepEqual(statesOf(shop), ["findings", "findings", "findings"]);
		assert.equal(shop.pulls.size, 0);
		assert.ok([7, 8, 9].every((number) => shop.item(number).unsent !== null));
	});

	it("what a person wants first goes out beside the one that is open", async (t) => {
		const shop = new OurShop(t);
		await shop.passes(7, "Add a gift card");
		await shop.passes(8, "Round the total");
		shop.first = ["acme/shop#8"];
		await shop.tick("ship");

		assert.deepEqual([shop.item(8).state, shop.sent.length], ["proposed", 2]);
	});

	it("is repaired here, too, before it goes out, and keeps its place in the line", async (t) => {
		const shop = new OurShop(t);
		await shop.passes(7, "Add a gift card");
		shop.addIssue({ number: 8, title: "Round the total" });
		await shop.tick("code");
		await shop.finish("code", 8, { ...BUILT, title: "Round the total" });
		await shop.tick("review");
		await shop.finish("review", 8, CHANGES);
		const { task, facts } = startOf(await shop.tick("ship"));
		assert.deepEqual([task, facts.sent_by_factory], ["ship", "private"]);
		shop.written = "two";
		await shop.finish("ship", 8, { answers: [] });
		assert.deepEqual([shop.item(8).state, shop.sent.length], ["built", 1]);
		await shop.tick("review");
		await shop.finish("review", 8, PASS);

		assert.deepEqual([shop.item(8).state, shop.pulls.size], ["ready", 1]);
		assert.doesNotMatch(JSON.stringify(shop.writes), /empty cart/i);
	});

	it("goes nowhere while Shipping is off, and says so", async (t) => {
		const shop = new OurShop(t);
		await shop.passes(7, "Add a gift card");
		await shop.passes(8, "Round the total");
		shop.loopsOn = ["code", "review"];
		shop.newest.ended = "merged";
		await shop.tick("review");
		shop.loopIsOn = false;
		await shop.tick("ship");

		assert.deepEqual(
			[shop.item(8).state, shop.item(8).note],
			["ready", "It passed its review here. Waits, since Shipping is switched off."],
		);
	});
});
