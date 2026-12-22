// The pictures of a review on a real server: from the files its agent took to the merge card and the Board, and gone with
// their piece of work.
import assert from "node:assert/strict";
import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { setTimeout as pause } from "node:timers/promises";
import type { JsonObject } from "@earendil-works/pi-roam/v1";
import type { FactoryId } from "../contract.ts";
import type { PictureId } from "../pictures.ts";
import { ask, issue, nothing, resultsOf, SHOP, start, World } from "./kit.ts";

let world: World;
/** The folder of the review. */
let folder: string;
beforeEach(async () => {
	world = await World.open();
	folder = join(world.clones, "review-12");
	mkdirSync(join(folder, "pictures"), { recursive: true });
	writeFileSync(join(folder, "pictures/before.png"), PNG);
	writeFileSync(join(folder, "pictures/after.png"), PNG);
});
afterEach(async () => {
	assert.deepEqual(world?.server.errors, []);
	await world?.close();
});

const PNG = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3);
const HEAD = "0a1b2c3d";
const TOOL = "souliane__factory__review__report";
const pull = issue({ key: `${SHOP}#12`, kind: "pull", number: 12, state: "reviewing", head: HEAD });
const PASS = {
	verdict: "pass",
	summary: "Fine.",
	findings: [],
	asked: [{ what: "A gift card", done: true, how: "/basket" }],
	proof: [{ test: "test_gift_card", fails_without: true }],
};
const LOOK = { page: "/basket", what: "The new button", width: 390 };
const SEEN = [{ ...LOOK, before: "pictures/before.png", after: "pictures/after.png" }];

/** A review that hands in each of `tries`, after which the factory asks whether to merge; then the line is gone. */
async function reviewed(...tries: JsonObject[][]): Promise<FactoryId> {
	const reports = tries.map((seen) => ({ tool: TOOL, input: { ...PASS, seen } }));
	const factory = await world.factory([...reports, "Done."]);
	const review = start(pull, { task: "review", title: "Review #12", branch: null, head: HEAD, folder });
	const ready = { ...pull, state: "asked-to-merge" } as const;
	world.says(
		{ answer: { ...nothing, items: [pull], actions: [review] } },
		{
			answer: {
				...nothing,
				items: [ready],
				actions: [ask(ready, { card: "merge", choices: ["Merge", "Not now"] })],
			},
		},
		{ answer: { ...nothing, items: [{ ...pull, state: "merged" }], actions: [{ type: "withdraw", key: pull.key }] } },
		{ answer: { ...nothing, items: [] } },
	);
	await world.only(factory, "review");
	return factory;
}

const load = (factory: FactoryId, picture: PictureId) =>
	world.with(factory, (held, ctx) => held.picture!({ picture }, ctx));

describe("what a review saw", () => {
	it("is on its line and on the merge card, and goes with the line", async () => {
		const factory = await reviewed(SEEN);
		const [card] = await world.cards(1);
		const [line] = await world.board(factory, "the pictures", ([row]) => (row?.seen.length ?? 0) > 0);

		const [seen] = line!.seen;
		assert.deepEqual({ ...seen, before: null, after: null }, { ...LOOK, before: null, after: null });
		assert.deepEqual((card!.input as { seen: unknown }).seen, line!.seen);
		assert.deepEqual((await load(factory, seen!.after)).content, PNG);

		await world.ran(factory, "review");
		await world.ran(factory, "review");
		await world.board(factory, "nothing", (rows) => rows.length === 0);
		await assert.rejects(async () => {
			while (await load(factory, seen!.after)) await pause(50);
		}, /picture/);
	});

	for (const [what, after, why] of [
		["a file outside of its folder", "pictures/out.png", /leads out of/],
		["no picture", "pictures/page.html", /page\.html is no PNG, JPEG or WebP/],
		["a file that isn't there", "pictures/none.png", /There is no/],
		["a path GitHub can't take", "pictures/one two.png", /has to be a plain path/],
		["a picture that is too large", "pictures/large.png", /large\.png is larger than 3 MB/],
	] as const)
		it(`is told to its agent, who can still repair it: ${what}`, async () => {
			writeFileSync(join(world.clones, "secret.png"), PNG);
			symlinkSync(join(world.clones, "secret.png"), join(folder, "pictures/out.png"));
			writeFileSync(join(folder, "pictures/page.html"), "<script>alert(1)</script>");
			writeFileSync(join(folder, "pictures/one two.png"), PNG);
			writeFileSync(join(folder, "pictures/large.png"), Buffer.concat([PNG, Buffer.alloc(3 * 1024 * 1024)]));
			const factory = await reviewed([{ ...LOOK, after }], SEEN);
			const [card] = await world.cards(1);
			const [line] = await world.board(factory, "the pictures", ([row]) => (row?.seen.length ?? 0) > 0);

			assert.deepEqual((card!.input as { seen: unknown }).seen, line!.seen);
			const entries = await world.transcript(line!.review!, "both reports", (now) => resultsOf(now).length === 2);
			assert.match(resultsOf(entries)[0]!, why);
		});
});
