// The list on a real server: who may change it and who only looks.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, until } from "@earendil-works/pi-roam/v1";
import { type KindServer, kindServer, within } from "@earendil-works/pi-roam/v1/testing";
import { TodoKind } from "../contract.ts";
import { todoPlugin } from "../plugin.ts";
import server from "../server.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let k: KindServer<typeof TodoKind>;
beforeEach(async () => {
	k = await kindServer({ name: todoPlugin.name, root: ROOT, server }, TodoKind, context);
});
afterEach(() => k.close());

async function listFor(role: "participant" | "viewer") {
	const ann = await k.person("Ann");
	const list = await k.thingIn(k.pi);
	await k.role(k.pi, list, { kind: "person", person: ann.person }, role);
	return { ann, list };
}

it("a Participant adds, changes, moves, ticks off and removes", async () => {
	const { ann, list } = await listFor("participant");
	await k.holding(ann, k.pi, list, async (ref, ctx) => {
		assert.deepEqual(await ref.add!({ items: [{ text: "a" }, { text: "b" }, { text: "c" }] }, ctx), [1, 2, 3]);
		await ref.move!({ item: 3, before: 1 }, ctx);
		await ref.change!({ changes: [{ item: 1, state: "done" }] }, ctx);
		await ref.remove!({ item: 2 }, ctx);
		const items = await until(ref.items!, (now) => now.length === 2, within("the list", ctx));
		assert.deepEqual(
			items.map(({ item, state }) => [item, state]),
			[
				[3, "open"],
				[1, "done"],
			],
		);
	});
});

it("a Viewer only looks", async () => {
	const { ann, list } = await listFor("viewer");
	await k.holding(ann, k.pi, list, async (ref, ctx) => {
		assert.deepEqual([ref.add, ref.change, ref.move, ref.remove], [undefined, undefined, undefined, undefined]);
		assert.deepEqual(await until(ref.items!, () => true, within("the list", ctx)), []);
	});
});
