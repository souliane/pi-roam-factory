// The pictures of a review on a real server: from the files its agent took to the merge card and the Board, and gone with
// their piece of work.
import assert from "node:assert/strict";
import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { setTimeout as pause } from "node:timers/promises";
import { inspect } from "node:util";
import { type JsonObject, until } from "@earendil-works/pi-roam/v1";
import { openNodeSqliteDatabase } from "@earendil-works/pi-roam/v1/server";
import { within } from "@earendil-works/pi-roam/v1/testing";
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
/** What the server reports in a test; it is nothing in most. */
let expected: readonly RegExp[] = [];
beforeEach(() => {
	expected = [];
});
afterEach(async () => {
	const errors = world?.server.errors.map((error) => inspect(error, { depth: 9 })) ?? [];
	assert.equal(errors.length, expected.length, errors.join());
	for (const [place, error] of errors.entries()) assert.match(error, expected[place]!);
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

/** What the factory's script answers in a page where `rules` are broken. */
const answer = (rules: readonly string[], width = 390) => {
	const round = rules.map((rule) => ({ rule, steps: [{ element: "input", id: "code", classes: [] }] }));
	return JSON.stringify({ width, rounds: [round, round] });
};

describe("what the script found in the pages", () => {
	/** The report the engine gets of a review that hands in `tries`. */
	const reported = async (...tries: JsonObject[][]) => {
		const factory = await reviewed(...tries);
		await world.cards(1);
		return { factory, report: ((await world.told(1)).at(-1) as { report: { page_faults?: unknown } }).report };
	};

	it("goes to the engine as what is new, whatever the agent says of it", async () => {
		writeFileSync(join(folder, "before.json"), answer(["label"]));
		writeFileSync(join(folder, "after.json"), answer(["label", "label", "sideways"]));
		const { report } = await reported([{ ...SEEN[0]!, checked: { before: "before.json", after: "after.json" } }]);
		assert.deepEqual(report.page_faults, [
			{ page: "/basket", width: 390, rule: "sideways", count: 1, at: ["input#code"] },
		]);
	});

	for (const [what, text, why] of [
		["no JSON", "It is fine.", /isn't what the page check answered/],
		["another shape", '{"width":390,"rounds":[[]]}', /isn't what the page check answered/],
		["another width", answer([], 1280), /from a page 1280 pixels wide, not 390/],
		["more than any answer", " ".repeat(600_000), /larger than any answer/],
	] as const)
		it(`is asked for again when it is ${what}`, async () => {
			writeFileSync(join(folder, "before.json"), answer([]));
			writeFileSync(join(folder, "after.json"), text);
			const checked = { before: "before.json", after: "after.json" };
			const { factory } = await reported([{ ...SEEN[0]!, checked }], SEEN);
			const [line] = await world.board(factory, "the pictures", ([row]) => (row?.seen.length ?? 0) > 0);
			const entries = await world.transcript(line!.review!, "both reports", (now) => resultsOf(now).length === 2);
			assert.match(resultsOf(entries)[0]!, why);
		});
});

const PICTURES = `"souliane.factory.picture-store:souliane.factory.pictures"`;
const ITEMS = `"souliane.factory.store:souliane.factory.items"`;

type Store = Awaited<ReturnType<typeof openNodeSqliteDatabase>>;

/** Runs `work` on the store of the running server. */
async function onStore<T>(work: (store: Store) => Promise<T>): Promise<T> {
	const store = await openNodeSqliteDatabase(join(world.server.dataDir, "server", "store.sqlite"));
	try {
		return await work(store);
	} finally {
		await store.close();
	}
}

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

	it("holds up no review when the pictures can't be kept: the repository says why", async () => {
		await onStore((store) =>
			store.exec(`CREATE TRIGGER full BEFORE INSERT ON ${PICTURES}
				BEGIN SELECT RAISE(ABORT, 'The disk is full.'); END`),
		);
		const factory = await reviewed(SEEN);
		const [card] = await world.cards(1);
		assert.deepEqual((card!.input as { seen?: unknown }).seen ?? [], []);
		const [repository] = await world.with(factory, (held, ctx) =>
			until(held.repositories!, ([row]) => (row?.warnings.length ?? 0) > 0, within("the warning", ctx)),
		);
		assert.match(
			repository!.warnings[0]!.text,
			/^#12: the pictures of its review can't be shown here: .*The disk is full\./,
		);
		expected = [/the store refused the commit \(The disk is full\.\)/];
	});

	it("isn't kept for a line that went away meanwhile", async () => {
		await onStore((store) =>
			store.exec(`CREATE TRIGGER gone AFTER INSERT ON ${PICTURES} BEGIN DELETE FROM ${ITEMS}; END`),
		);
		await reviewed(SEEN);
		await world.told(1);
		assert.deepEqual(await onStore((store) => store.all(`SELECT "key" FROM ${PICTURES}`)), []);
	});
});
