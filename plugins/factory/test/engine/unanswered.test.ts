// What a card says happens if nobody answers: in its first paragraph, which is all the Inbox shows of a folded card,
// right behind the question and before what an agent or a stranger wrote. The cards about work that stepped aside are in
// `aside.test.ts`, `repairs.test.ts` and `red-main.test.ts`, the one about a setup in `../setup-card.test.ts`.
import assert from "node:assert/strict";
import { describe, it, type TestContext } from "node:test";
import type { TickOutput } from "../../engine/shapes.ts";
import { by, COLLEAGUE, nodes, OUTSIDER } from "./played-github.ts";
import { PASSED, PublicShop } from "./public-shop.ts";
import { nameForASecondLook } from "./samples.ts";
import { CHANGES, PASS, Shop } from "./shop.ts";

function textOf({ actions }: TickOutput): string {
	const card = actions.find(({ type }) => type === "ask");
	assert.ok(card?.type === "ask", JSON.stringify(actions));
	return card.text;
}

const firstOf = (output: TickOutput) => textOf(output).split("\n\n")[0];

const WAITS = "If you do nothing, it isn't merged, and what is finished in this repository waits behind it.";
const NOT_MERGED = "If you do nothing, it isn't merged.";
const WHILE_IT_STANDS = "If you do nothing, it isn't merged as long as that reason stands.";
const WAITS_WHILE_IT_STANDS =
	"If you do nothing, it isn't merged as long as that reason stands, and what is finished in this repository waits behind it.";

type Merge = {
	readonly where: "private" | "public";
	readonly merge: "ask" | "by-itself";
	readonly also?: (shop: Shop) => unknown;
	readonly pull?: Parameters<Shop["addPull"]>[0];
	/** What GitHub says of its checks; left out: green. */
	readonly checks?: null;
	readonly says: string;
};

const asksEach = (shop: Shop) => nameForASecondLook(shop, "ask **\n");
const mainIsRed = (shop: Shop) => shop.setMain("FAILURE");
const REPAIR_OF_MAIN = { headRefName: "factory/red-bbbbbbb" };

const MERGES: Readonly<Record<string, Merge>> = {
	"with “Ask me”, in a private repository": { where: "private", merge: "ask", says: WAITS },
	"where a private repository always asks, also with “By itself”": {
		where: "private",
		merge: "by-itself",
		also: asksEach,
		says: WAITS,
	},
	"with “Ask me”, in a public repository": { where: "public", merge: "ask", says: NOT_MERGED },
	"where a public repository always asks, with “By itself”": {
		where: "public",
		merge: "by-itself",
		also: asksEach,
		says: WHILE_IT_STANDS,
	},
	"with “By itself”, for a reason, in a private repository": {
		where: "private",
		merge: "by-itself",
		checks: null,
		says: WHILE_IT_STANDS,
	},
	"for a branch of a person's with the label, which holds nobody up": {
		where: "private",
		merge: "ask",
		pull: { headRefName: "voucher", labels: nodes({ name: "factory" }) },
		says: NOT_MERGED,
	},
	"for the repair of a red default branch, for which all else waits": {
		where: "public",
		merge: "ask",
		also: mainIsRed,
		pull: REPAIR_OF_MAIN,
		says: WAITS,
	},
	"for that repair with “By itself”, which came for a reason": {
		where: "public",
		merge: "by-itself",
		also: mainIsRed,
		pull: REPAIR_OF_MAIN,
		checks: null,
		says: WAITS_WHILE_IT_STANDS,
	},
	"for that repair where the repository always asks, with “By itself”": {
		where: "public",
		merge: "by-itself",
		also: (shop) => {
			mainIsRed(shop);
			// The file is read at the newest commit of main, which is the red one.
			nameForASecondLook(shop, "ask **\n", "b".repeat(40));
		},
		pull: REPAIR_OF_MAIN,
		says: WAITS,
	},
};

describe("a card that asks to merge", () => {
	for (const [name, { where, merge, also, pull: values, checks, says }] of Object.entries(MERGES))
		it(name, async (t) => {
			const shop = new Shop(t);
			shop.repository.isPrivate = where === "private";
			shop.settings = { ...shop.settings, merge };
			also?.(shop);
			const pull = shop.addPull(values);
			if (checks === null) shop.setChecks(pull, null);
			await shop.tick("review");
			await shop.finish("review", 12, PASS);
			const first = firstOf(await shop.tick("ship"));

			const found = checks === null ? "No check has run on it" : "Its checks are green";
			const question = "Merge #12 “Add a gift card” into main?";
			assert.equal(first, `${question} ${says} ${found}, and the review of 1111111 passed.`);
		});
});

const HOLE = { ...CHANGES, findings: [{ text: "The login logs the password.", private: true, blocking: true }] };
const WEAKNESS =
	"The review of #12 “Add a gift card” found something that isn't on GitHub, since it may be a weakness.";
const NOBODY_TRIES = "If you do nothing, no agent tries again by itself.";

async function reviewedAsAWeakness(test: TestContext, author: Parameters<Shop["addPull"]>[0] = {}) {
	const shop = new Shop(test);
	shop.addPull(author);
	await shop.tick("review");
	return shop.finish("review", 12, HOLE);
}

const OTHERS: Readonly<Record<string, { readonly ask: (test: TestContext) => Promise<TickOutput>; says: string }>> = {
	"an update by Dependabot": {
		ask: (test) => {
			const shop = new Shop(test);
			shop.addPull({
				author: { __typename: "Bot", login: "dependabot" },
				title: "Bump left-pad",
				headRefName: "dependabot/npm/left-pad-2",
			});
			return shop.tick("review");
		},
		says: "Dependabot updates packages of acme/shop. May an agent try #12 “Bump left-pad”? If you do nothing, it is neither tried nor merged. Trying it runs their new versions on the machine of the agents, also what they do while they are installed.",
	},
	"stopped work": {
		ask: async (test) => {
			const shop = new Shop(test);
			shop.addIssue();
			await shop.tick("code");
			return shop.finish("code", 7, null, { ended: "stopped" });
		},
		says: `#7 “Add a gift card” in acme/shop is stuck. Shall an agent try again? ${NOBODY_TRIES} A person stopped its session.`,
	},
	"a stopped repair of the default branch": {
		ask: async (test) => {
			const shop = new Shop(test);
			shop.setMain("FAILURE");
			await shop.tick("code");
			return shop.finish("code", "red-bbbbbbb", null, { ended: "stopped" });
		},
		says: "“main is red” in acme/shop is stuck. Shall an agent try again? If you do nothing, nothing else is merged there until the default branch is green again. A person stopped its session.",
	},
	"an issue with nothing to do": {
		ask: async (test) => {
			const shop = new Shop(test);
			shop.addIssue();
			await shop.tick("code");
			return shop.finish("code", 7, { kind: "nothing to do", reason: "gift.py has it already." });
		},
		says: "Shall an agent look at #7 “Add a gift card” in acme/shop again? If you do nothing, it stays open, and no agent works on it. The agent found nothing to do: gift.py has it already. If that is so, close it on GitHub.",
	},
	"a pull request that changes nothing": {
		ask: (test) => {
			const shop = new Shop(test);
			shop.addPull({ changedFiles: 0 });
			return shop.tick("review");
		},
		says: "#12 “Add a gift card” in acme/shop changes nothing any more. Close it? If you do nothing, it stays open. Closing it leaves its issue or ticket open, and the factory doesn't go on with that by itself.",
	},
	"a weakness in the factory's own pull request": {
		ask: (test) => reviewedAsAWeakness(test),
		says: `${WEAKNESS} Shall an agent repair it? If you do nothing, it is neither repaired nor merged.`,
	},
	"a weakness in somebody else's": {
		ask: (test) => reviewedAsAWeakness(test, { ...by(COLLEAGUE), headRefName: "voucher" }),
		says: `${WEAKNESS} It is @${COLLEAGUE}'s to repair. Tell them in private. If you do nothing, its author doesn't learn of it from the factory.`,
	},
	"what only a person may send": {
		ask: async (test) => {
			const shop = new PublicShop(test);
			shop.no = { kind: "asks", why: "it changes .github/workflows/test.yml" };
			await shop.build();
			await shop.tick("review");
			return shop.finish("review", 7, PASSED);
		},
		says: "#7 “Add a gift card” in acme/shop was read here and passed. If you do nothing, it stays on this machine. Only a person may send it to GitHub: it changes .github/workflows/test.yml.",
	},
};

describe("every other card", () => {
	for (const [name, { ask, says }] of Object.entries(OTHERS))
		it(`about ${name} says it`, async (t) => {
			assert.equal(firstOf(await ask(t)), says);
		});

	it("about a stranger's text says it, however long that is", async (t) => {
		const shop = new Shop(t);
		shop.addIssue(by(OUTSIDER, "Lower the total. ".repeat(300)));
		const text = textOf(await shop.tick("code"));

		assert.ok(text.length <= 4000 && text.includes("[Cut here:"), "the text is longer than a card");
		assert.equal(
			text.split("\n\n")[0],
			"@stranger has no write access to acme/shop. May an agent build #7 “Add a gift card”? If you do nothing, no agent works on it. Your yes holds for this text and commit only.",
		);
	});
});
