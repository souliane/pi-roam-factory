// What people set for one repository reaches the engine with the rest of the settings.
import assert from "node:assert/strict";
import { it } from "node:test";
import { nothing, SHOP, World } from "./kit.ts";

it("keeps the pictures of one repository off GitHub", async (t) => {
	const world = await World.open();
	t.after(() => world.close());
	const factory = await world.factory([]);
	world.says({ answer: nothing });
	const told = async () => {
		await world.ran(factory, "code");
		return world.asked().at(-1)!.input.settings.picturesOnGitHub;
	};
	assert.equal(await told(), null, "nobody chose");

	await world.with(factory, (held, ctx) => held.changeRepository!({ repository: SHOP, picturesOnGitHub: false }, ctx));
	assert.equal(await told(), false);
	await assert.rejects(
		world.with(factory, (held, ctx) =>
			held.changeRepository!({ repository: "acme/none", picturesOnGitHub: false }, ctx),
		),
	);
});
