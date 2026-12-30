// A card waits before anybody sees it: what goes away by itself meanwhile is never asked.
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { setTimeout as pause } from "node:timers/promises";
import { RequestInbox, uuidv7 } from "@earendil-works/pi-roam/v1";
import type { FactoryId } from "../contract.ts";
import type { Item } from "../engine/shapes.ts";
import { HOUR, MINUTE } from "../engine/time.ts";
import { askedFrom } from "../engine/when-asked.ts";
import { ask, issue, nothing, SHOP, World } from "./kit.ts";

const pull = issue({ key: `${SHOP}#12`, kind: "pull", number: 12, state: "asked-to-merge", branch: "factory/12-x" });
const NOW = Date.parse("2026-12-22T12:00:00Z");

describe("a card", () => {
	const minutes = (item: Item | undefined, change: Partial<Parameters<typeof askedFrom>[0]> = {}) =>
		(askedFrom({ card: "merge", item, items: [], steps: [], since: NOW, ...change }) - NOW) / MINUTE;

	it("is shown after twenty minutes, also one about a whole repository", () => {
		assert.deepEqual([minutes(pull), minutes(undefined, { card: "stuck" })], [20, 20]);
	});

	for (const [what, item, change] of [
		["a stranger's text", pull, { card: "outsider" }],
		["a red default branch", { ...pull, kind: "main" }, {}],
		[
			"the pull request that repairs that",
			pull,
			{ items: [{ ...pull, key: "main", kind: "main", state: "proposed" }] },
		],
		["a weakness", { ...pull, secret: "Anybody can read it." }, {}],
		["what is told to a person alone", { ...pull, told: "A key lies there." }, {}],
	] as const)
		it(`is shown at once about ${what}`, () => assert.equal(minutes(item, change), 0));

	it("waits when a repair of the default branch is over that had its branch", () => {
		assert.equal(minutes(pull, { items: [{ ...pull, key: "main", kind: "main", state: "merged" }] }), 20);
	});

	it("that was taken back counts from its first time, for two hours", () => {
		const asked = (ago: number, to: Item["state"] = "asked-to-merge") => ({ to, at: NOW - ago });
		assert.equal(minutes(pull, { steps: [asked(15 * MINUTE), asked(5 * MINUTE)] }), 5);
		assert.equal(minutes(pull, { steps: [asked(90 * MINUTE)] }), -70);
		assert.equal(minutes(pull, { steps: [asked(3 * HOUR), asked(MINUTE, "ready")] }), 20);
	});
});

describe("the Inbox", () => {
	let world: World;
	beforeEach(async () => {
		world = await World.open();
	});
	afterEach(async () => {
		assert.deepEqual(world?.server.errors, []);
		await world?.close();
	});

	const asks = { ...nothing, items: [pull], actions: [ask(pull, { card: "merge", choices: ["Merge", "Not now"] })] };
	/** Every card there is, or was. */
	const all = () =>
		world.as(async (ctx) => {
			const inbox = await ctx.get(RequestInbox, {});
			const pages = [
				await inbox.page({ limit: 10, closed: false }, ctx),
				await inbox.page({ limit: 10, closed: true }, ctx),
			];
			return pages.flatMap(({ rows }) => rows);
		});

	/** A factory with a loop on that does nothing here: with none on, no card comes. */
	const atWork = async () => {
		const factory = await world.factory([]);
		await world.only(factory, "review");
		// Its first look is over before a test says what the next one finds.
		await world.ran(factory, "review");
		return factory;
	};
	const switchOn = (factory: FactoryId, on: boolean) =>
		world.with(factory, (held, ctx) => held.switchLoop!({ loop: "review", on }, ctx));

	it("has none of a factory with no loop on, and has it once one is on", async () => {
		const [factory, other] = [await world.factory([]), await world.factory([], ["acme/bakery"])];
		world.says({ answer: asks }, { answer: { ...asks, actions: [] } });
		await world.ran(factory, "ship");
		await pause(6000);
		assert.deepEqual([await all(), await world.picked(0)], [[], []]);
		await world.board(factory, "its line", ([row]) => row?.state === "asked-to-merge");

		await switchOn(other, true);
		await pause(6000);
		assert.deepEqual(await all(), []);
		await switchOn(factory, true);

		const [card] = await world.cards(1);
		await world.board(factory, "the card on its line", ([row]) => row?.request === card!.request);
	});

	it("keeps a card that is up when the last loop goes off, and its answer counts", async () => {
		const factory = await atWork();
		world.says({ answer: asks }, { answer: { ...asks, actions: [] } });
		await world.ran(factory, "ship");
		const [card] = await world.cards(1);
		await switchOn(factory, false);
		await world.restart();
		assert.equal((await world.cards(1))[0]!.request, card!.request);

		await world.settle(card!.request, "Merge");

		await world.cards(0);
		await world.ran(factory, "ship");
		assert.deepEqual(await world.picked(1), [{ key: pull.key, card: "merge", answer: "Merge" }]);
	});

	it("never has a card that went away in time", async () => {
		const factory = await atWork();
		world.engine.waitsBeforeCards = HOUR;
		// The loop that is on may look in between and take an answer: the next one comes once this one is on the Board.
		world.says({ answer: asks }, { answer: { ...asks, actions: [] } });
		await world.ran(factory, "ship");
		const [line] = await world.board(factory, "its line", ([row]) => row?.state === "asked-to-merge");
		assert.equal(line?.request, null);
		const ready = { ...nothing, items: [{ ...pull, state: "ready" as const }] };
		world.says({ answer: { ...ready, actions: [{ type: "withdraw", key: pull.key }] } }, { answer: ready });
		await world.ran(factory, "ship");
		// A question left there by mistake is now on its card within these seconds.
		world.engine.waitsBeforeCards = 0;
		await pause(6000);

		assert.deepEqual(await all(), []);
	});

	it("has it once its time is over, also after a restart meanwhile", async () => {
		const factory = await atWork();
		world.engine.waitsBeforeCards = HOUR;
		world.says({ answer: asks }, { answer: { ...asks, actions: [] } });
		await world.ran(factory, "ship");
		await world.restart();
		assert.deepEqual(await all(), []);
		// Its time is over now: the card's job asks for it anew every few seconds.
		world.engine.waitsBeforeCards = 0;

		const [card] = await world.cards(1);
		await world.board(factory, "the card on its line", ([row]) => row?.request === card!.request);
		assert.equal((await all()).length, 1);
	});

	it("has it at once when somebody at the Board asks for it, one card however often, and its answer counts", async () => {
		const factory = await world.factory([]);
		world.engine.waitsBeforeCards = HOUR;
		world.says({ answer: asks }, { answer: { ...nothing, items: [{ ...pull, state: "merging" }] } });
		await world.ran(factory, "ship");
		const bringUp = (key: string) =>
			world.with(factory, (held, ctx) => held.askNow!({ repository: SHOP, key }, ctx)) as Promise<{
				request: string;
			}>;
		await assert.rejects(bringUp(`${SHOP}#99`), /Nothing is asked about it any more/);
		const [first, second] = await Promise.all([bringUp(pull.key), bringUp(pull.key)]);
		const [card] = await world.cards(1);
		assert.deepEqual([first.request, second.request], [card!.request, card!.request]);
		await world.board(factory, "the card on its line", ([row]) => row?.request === card!.request);
		await world.settle(card!.request, "Merge");

		assert.deepEqual(await world.picked(1), [{ key: pull.key, card: "merge", answer: "Merge" }]);
		await assert.rejects(bringUp(pull.key), /Nothing is asked about it any more/);
	});

	// The last one: every id made after it lies in the future, too.
	it("has it at once when the clock was set back since", async () => {
		const factory = await atWork();
		world.engine.waitsBeforeCards = 8000;
		const { now } = Date;
		world.pass(HOUR);
		uuidv7();
		Date.now = now;
		world.says({ answer: asks }, { answer: { ...asks, actions: [] } });
		await world.ran(factory, "ship");
		const began = now();
		await world.cards(1);

		assert.ok(now() - began < 6000);
	});
});
