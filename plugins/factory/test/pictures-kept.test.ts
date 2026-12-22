// The pictures of a change on a real server: kept and replaced per piece of work, deleted with it and with the factory,
// and handed over only to who may see the factory.

import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { person } from "@earendil-works/pi-roam/v1/testing";
import type { FactoryId } from "../contract.ts";
import { PictureStore } from "../picture-store.server.ts";
import { PICTURE_BYTES_MAX, type PictureId, pictureKind, SEEN_MAX } from "../pictures.ts";
import { World } from "./kit.ts";

const PNG = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3);
const JPEG = Uint8Array.of(0xff, 0xd8, 0xff, 4, 5);
const PAGE = { page: "/basket", what: "The price with tax", width: 390 };
const WORK = { repository: "acme/Shop", key: "pull:12" };

let world: World;
let factory: FactoryId;
before(async () => {
	world = await World.open();
	factory = await world.factory(["Done."], []);
});
after(() => world?.close());

type Call = Parameters<Parameters<World["server"]["host"]["root"]>[0]>[0];
const store = <T>(run: (ctx: Call) => Promise<T>) => world.server.host.root(run, context);
const keep = (seen: { page: string; what: string; width: number; before: Uint8Array | null; after: Uint8Array }[]) =>
	store(async (ctx) => (await ctx.get(PictureStore, {})).keep({ factory, ...WORK, seen }, ctx));
/** The picture as who opens the factory gets it. */
const load = (picture: PictureId, who: PiRoamPrincipal = world.owner) =>
	world.as(async (ctx) => (await world.hold(factory, ctx)).picture!({ picture }, ctx), who);
const GONE = { reason: "args" };

describe("a kept picture", () => {
	it("is handed over as the kind of picture it is", async () => {
		const [seen] = await keep([{ ...PAGE, before: JPEG, after: PNG }]);
		assert.deepEqual(await load(seen!.after), { mime: "image/png", content: PNG });
		assert.deepEqual(await load(seen!.before!), { mime: "image/jpeg", content: JPEG });
	});

	it("is nobody's who may not see the factory", async () => {
		const [seen] = await keep([{ ...PAGE, before: null, after: PNG }]);
		const stranger = await person(world.server, { name: "Mallory" }, context);
		await assert.rejects(load(seen!.after, stranger), { code: "forbidden" });
	});

	it("goes when newer ones are kept for the same work, whatever the case of the repository's name", async () => {
		const [old] = await keep([{ ...PAGE, before: null, after: PNG }]);
		const [now] = await store(async (ctx) =>
			(await ctx.get(PictureStore, {})).keep(
				{ factory, repository: "acme/shop", key: WORK.key, seen: [{ ...PAGE, before: null, after: JPEG }] },
				ctx,
			),
		);
		await assert.rejects(load(old!.after), GONE);
		assert.equal((await load(now!.after)).mime, "image/jpeg");
	});

	it("goes with its piece of work, and leaves another's alone", async () => {
		const [one] = await keep([{ ...PAGE, before: null, after: PNG }]);
		await store(async (ctx) => (await ctx.get(PictureStore, {})).forget({ factory, ...WORK, key: "pull:13" }, ctx));
		assert.equal((await load(one!.after)).mime, "image/png");
		await store(async (ctx) => (await ctx.get(PictureStore, {})).forget({ factory, ...WORK }, ctx));
		await assert.rejects(load(one!.after), GONE);
	});
});

describe("what is no picture", () => {
	it("isn't kept, and what was there stays", async () => {
		const [good] = await keep([{ ...PAGE, before: null, after: PNG }]);
		const page = new TextEncoder().encode("<script>alert(1)</script>");
		const large = new Uint8Array(PICTURE_BYTES_MAX + 1);
		large.set(PNG);
		const many = Array.from({ length: SEEN_MAX + 1 }, () => ({ ...PAGE, before: null, after: PNG }));
		for (const seen of [
			[{ ...PAGE, before: null, after: page }],
			[{ ...PAGE, before: page, after: PNG }],
			[{ ...PAGE, before: null, after: large }],
			many,
		])
			await assert.rejects(keep(seen), /each a PNG, JPEG or WebP/);
		assert.equal((await load(good!.after)).mime, "image/png");
	});

	it("is known by its first bytes alone", () => {
		const webp = Uint8Array.of(0x52, 0x49, 0x46, 0x46, 9, 9, 9, 9, 0x57, 0x45, 0x42, 0x50, 1);
		const svg = new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'/>");
		assert.deepEqual([PNG, JPEG, webp, svg, new Uint8Array()].map(pictureKind), [
			"image/png",
			"image/jpeg",
			"image/webp",
			undefined,
			undefined,
		]);
	});
});
