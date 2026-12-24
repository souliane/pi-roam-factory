// A card about stuck work goes by itself once the work goes on in another way.
import assert from "node:assert/strict";
import { it } from "node:test";
import { Shop } from "./shop.ts";

for (const loop of ["code", "review", "ship"] as const)
	it(`is taken back once the pull request is open again, as the ${loop} loop sees it`, async (t) => {
		const shop = new Shop(t);
		shop.addIssue();
		await shop.tick("code");
		const pull = shop.addPull();
		pull.ended = "closed";
		await shop.finish("code", 7, null, { ended: "stopped" });
		assert.equal(shop.item(7).state, "stuck");

		pull.ended = null;
		const { actions } = await shop.tick(loop);

		const back = actions.filter(({ type }) => type === "withdraw");
		assert.deepEqual(back, [{ type: "withdraw", key: "acme/shop#7" }]);
		assert.equal(shop.item(7).state, "proposed");
	});
