// The issue of an agent that waits for a person's answer: what it says now goes along with the look, for the agent to hear.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { by, COLLEAGUE, nodes, OUTSIDER, OWNER } from "./played-github.ts";
import { edited } from "./played-threads.ts";
import { CHANGES, Shop } from "./shop.ts";

const [ISSUE, PULL] = ["acme/shop#7", "acme/shop#12"];

describe("what the issue says while its agent waits for an answer", () => {
	it("comes with each look, as it reads now", async (t) => {
		const shop = new Shop(t);
		const issue = shop.addIssue();
		await shop.tick("code");
		assert.equal((await shop.tick("code")).whileAsked, undefined, "nobody waits");
		shop.room = { asking: [ISSUE] };
		issue.body = "Sell them in dollars, too.";
		const { whileAsked } = await shop.tick("code");
		assert.deepEqual(whileAsked, [{ key: ISSUE, issues: [{ number: 7, body: issue.body }] }]);
	});

	it("is that of the issue which a pull request closes, where its repair waits", async (t) => {
		const shop = new Shop(t);
		const issue = shop.addIssue();
		const closes = { number: 7, repository: { nameWithOwner: "acme/shop" } };
		shop.addPull({ closingIssuesReferences: nodes(closes) });
		await shop.tick("review");
		await shop.finish("review", 12, CHANGES);
		await shop.tick("ship");
		shop.room = { asking: [PULL] };
		const { whileAsked } = await shop.tick("ship");
		assert.deepEqual(
			whileAsked?.map(({ key, issues }) => [key, issues[0]?.body]),
			[[PULL, issue.body]],
		);
	});

	it("is only told where whoever changed it last may write to the repository", async (t) => {
		const shop = new Shop(t);
		const issue = shop.addIssue();
		await shop.tick("code");
		shop.room = { asking: [ISSUE] };
		const told = async (editor: string | null) => {
			Object.assign(issue, edited(editor));
			return ((await shop.tick("code")).whileAsked ?? []).length;
		};
		assert.deepEqual([await told(OWNER), await told(COLLEAGUE)], [1, 1]);
		assert.deepEqual([await told(OUTSIDER), await told(null)], [0, 0], "nor where nobody can say who it was");
	});

	it("is never a stranger's: their new text is asked about first", async (t) => {
		const shop = new Shop(t);
		shop.addIssue(by(OUTSIDER, "Sell gift cards."));
		await shop.tick("code");
		await shop.answer("code", 7, "outsider", "Yes, go ahead");
		shop.room = { asking: [ISSUE, "acme/shop#99"] };
		assert.equal((await shop.tick("code")).whileAsked, undefined);
	});
});
