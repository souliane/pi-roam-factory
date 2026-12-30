// The default branch after a merge: when its checks fail, an agent repairs it without a question, and nothing new is merged.
import assert from "node:assert/strict";
import { describe, it, type TestContext } from "node:test";
import { isTheRepairOfMain } from "../../engine/red-main.ts";
import type { Pull, Repository } from "../../engine/things.ts";
import { kinds, PASS, Shop } from "./shop.ts";

const RED = "red-bbbbbbb";

/** #12 was merged by itself, and #13 is reviewed and ready. */
async function afterAMerge(test: TestContext): Promise<Shop> {
	const shop = new Shop(test);
	shop.settings = { ...shop.settings, merge: "by-itself" };
	shop.addPull();
	await shop.tick("review");
	await shop.finish("review", 12, PASS);
	await shop.tick("ship");
	assert.equal(shop.item(12).state, "merged");

	shop.addPull({ number: 13, headRefName: "factory/8-another" });
	await shop.tick("review");
	await shop.finish("review", 13, PASS);
	return shop;
}

describe("a red default branch", () => {
	it("is repaired without a question, and nothing is merged until it is green", async (t) => {
		const shop = await afterAMerge(t);
		shop.setMain("FAILURE");

		const [start] = (await shop.tick("code")).actions;
		assert.ok(start?.type === "start");
		assert.deepEqual([start.task, start.branch], ["code", "factory/red-bbbbbbb"]);
		assert.match(String(start.facts.body), /- test https:\/\/ci\.example\/1$/);
		assert.deepEqual(kinds(await shop.tick("code")), []);
		assert.deepEqual(kinds(await shop.tick("ship")), []);
		assert.equal(shop.item(13).note, "The review passed. Not merged yet: the checks of main fail.");

		shop.setMain("PENDING", "c".repeat(40));
		assert.deepEqual(kinds(await shop.tick("code")), [], "running checks say nothing yet");
		await shop.tick("ship");
		assert.equal(shop.item(13).state, "ready");

		shop.setMain("SUCCESS", "c".repeat(40));
		assert.deepEqual(kinds(await shop.tick("code")), ["stop"]);
		assert.equal(shop.item(RED).note, "It is green again.");
		await shop.tick("ship");
		assert.equal(shop.item(13).state, "merged");
	});

	it("has its repair merged, also while it is red", async (t) => {
		const shop = await afterAMerge(t);
		shop.setMain("FAILURE");
		await shop.tick("code");

		shop.branches.add("factory/red-bbbbbbb");
		await shop.finish("code", RED, { kind: "pull request", title: "Round the total", text: "It was cut." });
		await shop.tick("review");
		await shop.finish("review", 14, PASS);
		await shop.tick("ship");

		assert.equal(shop.item(14).state, "merged");
		assert.equal(shop.item(13).state, "ready");
	});

	it("stays as it is after a no, and holds the merges all the same", async (t) => {
		const shop = await afterAMerge(t);
		shop.setMain("FAILURE");
		await shop.tick("code");
		await shop.finish("code", RED, null, { ended: "stopped" });
		await shop.answer("code", RED, "stuck", "Leave it");
		shop.setMain("FAILURE", "c".repeat(40));

		assert.deepEqual(kinds(await shop.tick("code")), []);
		await shop.tick("ship");
		assert.equal(shop.item(13).state, "ready");
	});

	it("is repaired again when it was green in between", async (t) => {
		const shop = await afterAMerge(t);
		shop.setMain("FAILURE");
		await shop.tick("code");
		shop.setMain("SUCCESS");
		await shop.tick("code");
		shop.setMain("FAILURE", "c".repeat(40));

		assert.deepEqual(kinds(await shop.tick("code")), ["start"]);
	});

	it("takes the merge card of another pull request back", async (t) => {
		const shop = await afterAMerge(t);
		shop.settings = { ...shop.settings, merge: "ask" };
		assert.deepEqual(kinds(await shop.tick("ship")), ["ask"]);
		shop.setMain("FAILURE");

		assert.deepEqual(kinds(await shop.tick("ship")), ["withdraw"]);
	});
});

describe("the repair of a red default branch that doesn't come out", () => {
	const SAID = "Nothing to change here: the check fails on every commit.";

	/** The repair's pull request #14, whose one check stays red; its agent says why and changes nothing. */
	async function untilItStepsAside(test: TestContext): Promise<Shop> {
		const shop = await afterAMerge(test);
		shop.setMain("FAILURE");
		await shop.tick("code");
		shop.branches.add("factory/red-bbbbbbb");
		await shop.finish("code", RED, { kind: "pull request", title: "Round the total", text: "It was cut." });
		shop.setChecks(shop.pulls.get(14)!, "FAILURE");
		await shop.tick("ship");
		for (const _ of [1, 2]) await shop.finish("ship", 14, { answers: [{ thread: null, text: SAID }] });
		assert.equal(shop.item(14).state, "aside");
		return shop;
	}

	it("asks a person at the next look, in the agent's own words, and once", async (t) => {
		const shop = await untilItStepsAside(t);
		const { actions } = await shop.tick("ship");
		const card = actions.find(({ type }) => type === "ask");

		assert.ok(card?.type === "ask", JSON.stringify(shop.item(14)));
		assert.match(
			card.text,
			/^The repair of main in acme\/shop is stuck: #14 “Round the total”\. Shall an agent try once more\? If you do nothing, nothing else is merged there until the default branch is green again\.\n\n/,
		);
		assert.ok(card.text.includes(SAID), card.text);
		assert.deepEqual([card.card, card.choices], ["stuck", ["Try again", "Leave it"]]);

		shop.setMain("FAILURE", "c".repeat(40));
		for (const loop of ["code", "review", "ship"] as const) assert.deepEqual(kinds(await shop.tick(loop)), []);
	});

	it("goes on with an agent after “Try again”", async (t) => {
		const shop = await untilItStepsAside(t);
		await shop.tick("ship");
		await shop.answer("ship", 14, "stuck", "Try again");
		await shop.tick("review");

		assert.ok(!["stuck", "aside"].includes(shop.item(14).state), shop.item(14).state);
	});

	it("asks once more, and once, when that agent brings nothing either", async (t) => {
		const shop = await untilItStepsAside(t);
		await shop.tick("ship");
		await shop.answer("ship", 14, "stuck", "Try again");
		const cards: string[] = [];
		for (let look = 0; look < 6; look++) {
			const { state } = shop.item(14);
			const { actions } =
				state === "fixing"
					? await shop.finish("ship", 14, { answers: [{ thread: null, text: SAID }] })
					: await shop.tick("ship");
			cards.push(...actions.flatMap((action) => (action.type === "ask" ? [action.card] : [])));
		}

		assert.deepEqual([cards, shop.item(14).state], [["stuck"], "stuck"]);
	});

	it("waits as all others do once main is green, and where the branch is somebody's fork", async (t) => {
		const green = await untilItStepsAside(t);
		green.setMain("SUCCESS", "c".repeat(40));
		assert.deepEqual(kinds(await green.tick("ship")), ["start"], "main has moved on");

		const pull = { ours: false, base: "main", branch: "factory/red-bbbbbbb" } as Pull;
		const red = { defaultBranch: "main", newest: { checks: "red" } } as Repository;
		assert.deepEqual(
			[isTheRepairOfMain(pull, [], red), isTheRepairOfMain({ ...pull, ours: true }, [], red)],
			[false, true],
		);
	});
});
