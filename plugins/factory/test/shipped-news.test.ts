// A new version of the plugin that ships another text for a loop.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BACKGROUND_CONTEXT, type TypedPath, until } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { thingsStore, within } from "@earendil-works/pi-roam/v1/testing";
import { CodeStore } from "../code-store.server.ts";
import { FactoryKind } from "../contract.ts";
import { answer, factory, theCard, withFactory, world } from "./code-kit.ts";

withFactory();

describe("a new version of the plugin with another text for a loop", () => {
	const ships = (code: string) =>
		world.server.host.root(async (ctx) => {
			const store = await ctx.get(CodeStore, {});
			await store.shippedNow({ factory, texts: { code, review: "Review.", ship: "Ship." } }, ctx);
		}, BACKGROUND_CONTEXT);
	const instruction = () =>
		world.with(factory, async (held, ctx) => {
			const loops = await until(held.loops!, () => true, ctx);
			return loops.find(({ loop }) => loop === "code");
		});

	it("asks who wrote their own, leaves everybody else alone, and takes the shipped one on a yes", async () => {
		await ships("Build.");
		await ships("Build it.");
		await world.cards(0);
		await world.with(factory, (held, ctx) => held.changeLoop!({ loop: "code", instruction: "My way." }, ctx));
		await ships("Build it well.");
		const card = await theCard();
		assert.deepEqual(card.keys, ["loops.code.text"]);
		assert.equal((await instruction())?.instruction, "My way.");
		await answer(card.request, card.keys);
		await world.with(factory, async (held, ctx) => {
			const taken = (loops: readonly { loop: string; shipped: boolean }[]) =>
				loops.some(({ loop, shipped }) => loop === "code" && shipped);
			await until(held.loops!, taken, within("the shipped text", ctx));
		});
	});

	it("leaves a text alone whose person says so", async () => {
		await ships("Build.");
		await world.with(factory, (held, ctx) => held.changeLoop!({ loop: "code", instruction: "My way." }, ctx));
		await ships("Build it.");
		await answer((await theCard()).request, []);
		await world.cards(0);
		await ships("Build it.");
		await world.cards(0);
		assert.equal((await instruction())?.instruction, "My way.");
	});

	it("takes a yes also after the factory moved, though it follows no repository", async () => {
		await ships("Build.");
		await world.with(factory, (held, ctx) => held.changeLoop!({ loop: "code", instruction: "My way." }, ctx));
		await ships("Build it.");
		const card = await theCard();
		const things = await thingsStore(world.server.host, BACKGROUND_CONTEXT);
		const by = { kind: "person", person: world.owner.person } as const;
		const workspace = await things.makeWorkspace(
			{
				kind: Project.name,
				name: "Elsewhere",
				workspace: world.pi,
				input: { folder: world.clones as TypedPath, machine: world.machine },
				by,
			},
			BACKGROUND_CONTEXT,
		);
		await things.move({ thing: factory, from: world.pi, workspace }, BACKGROUND_CONTEXT);
		await world.server.host.root(
			async (ctx) => (await ctx.get(CodeStore, {})).placed({ factory, workspace }, ctx),
			BACKGROUND_CONTEXT,
		);
		await answer(card.request, card.keys);
		await world.as(async (ctx) => {
			const held = await ctx.get(FactoryKind.contract, { workspace, thing: factory });
			const isShipped = (loops: readonly { loop: string; shipped: boolean }[]) =>
				loops.some(({ loop, shipped }) => loop === "code" && shipped);
			assert.ok(isShipped(await until(held.loops!, isShipped, within("the shipped text, elsewhere", ctx))));
		});
	});
});
