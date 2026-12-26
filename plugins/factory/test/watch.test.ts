// On a real server: what only GitHub knows brings a loop to look, what Factory knows by itself does so at once, and while
// little is left of GitHub's allowance the factory says so.
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { setTimeout as pause } from "node:timers/promises";
import { comes } from "../../shared/test/comes.ts";
import type { FactoryId } from "../contract.ts";
import { issue, nothing, type Run, World } from "./kit.ts";

let world: World;
beforeEach(async () => {
	world = await World.open();
});
afterEach(async () => {
	assert.deepEqual(world?.server.errors, []);
	await world?.close();
});

const LITTLE =
	"GitHub has little left of what this sign-in may ask in an hour, so Factory looks for news less often until there is more again.";

/** The ticks that began, by their loop. */
const looks = () =>
	world
		.asked()
		.filter(({ at }) => at === "start")
		.map(({ input }) => input.loop);

const ran = ({ running, lastRunAt }: Run) => !running && lastRunAt !== null;

/** Whether `count` repositories of the factory say that little is left. */
const warned = (factory: FactoryId, count: number) =>
	world.with(factory, async (held, ctx) => {
		const said = (await held.repositories!.value).flatMap(({ warnings }) => warnings.map(({ text }) => text));
		if (said.filter((text) => text === LITTLE).length === count) return true;
		await pause(100, undefined, { signal: ctx.abortSignal });
		return false;
	});

/** Waits until `count` more glances were asked for. */
async function glances(count: number): Promise<void> {
	const until = world.engine.glanced + count;
	await comes("more glances", () => world.engine.glanced >= until);
}

describe("what only GitHub knows", () => {
	it("brings a loop to look once a glance shows it something new, and not before", async () => {
		const factory = await world.factory([]);
		await world.only(factory, "code");
		const first = await world.run(factory, "code", "its first look", ran);
		await glances(1);
		assert.deepEqual(looks(), ["code"], "a glance that shows the same is no news");

		world.engine.shows = { code: 1, review: 0, ship: 0 };
		await world.run(factory, "code", "another look", ({ lastRunAt }) => lastRunAt! > first.lastRunAt!);
		assert.deepEqual(looks(), ["code", "code"]);
	});

	it("is asked rarely while little is left of the allowance, which the repositories say until then", async () => {
		const factory = await world.factory([]);
		world.engine.isAllowanceLow = true;
		await world.only(factory, "code");
		while (!(await warned(factory, 1)));
		const asked = world.engine.glanced;
		await pause(20_000);
		assert.equal(world.engine.glanced, asked, "no glance while it rests");

		world.engine.isAllowanceLow = false;
		await world.restart();
		while (!(await warned(factory, 0)));
	});

	it("starts few looks that nobody asked for while little is left, and one asked for at once", async () => {
		const factory = await world.factory([]);
		world.engine.isAllowanceLow = true;
		await world.only(factory, "code");
		while (!(await warned(factory, 1)));
		await world.with(factory, (held, ctx) => held.switchLoop!({ loop: "review", on: true }, ctx));
		await pause(2000);
		assert.deepEqual(looks(), ["code"], "reviewing waits for its turn");

		await world.with(factory, (held, ctx) => held.runNow!({ loop: "review" }, ctx));
		await world.run(factory, "review", "its look", ran);
		assert.deepEqual(looks(), ["code", "review"]);
	});
});

describe("checks whose end no glance may show", () => {
	it("are looked at again within a minute", async () => {
		const factory = await world.factory([]);
		world.says({ answer: { ...nothing, endsUnseen: true } });
		await world.only(factory, "code");
		const { nextRunAt, lastRunAt } = await world.run(factory, "code", "its first look", ran);
		assert.equal(nextRunAt! - lastRunAt!, 45_000);
	});
});

describe("a repository in which nothing is open", () => {
	const first = async () => {
		const factory = await world.factory([]);
		world.says({ answer: { ...nothing, isQuiet: true } });
		await world.only(factory, "code");
		const { nextRunAt, lastRunAt } = await world.run(factory, "code", "its first look", ran);
		return (nextRunAt! - lastRunAt!) / 60_000;
	};

	it("is looked at once in an hour, and at once where a glance shows news", async () => {
		assert.equal(await first(), 60);
		world.engine.shows = { code: 1, review: 0, ship: 0 };
		await comes("another look", () => looks().length === 2);
	});

	it("has every loop look within a quarter of an hour again once one of them finds something open", async () => {
		const factory = await world.factory([]);
		world.says({ answer: { ...nothing, isQuiet: true } });
		await world.only(factory, "code");
		await world.run(factory, "code", "its first look", ran);
		world.says({ answer: { ...nothing, items: [issue()] } });
		await world.with(factory, (held, ctx) => held.switchLoop!({ loop: "review", on: true }, ctx));
		const { lastRunAt } = await world.run(factory, "review", "a look that finds an issue", ran);
		const { nextRunAt } = await world.run(factory, "code", "its next look", () => true);
		assert.equal(nextRunAt! - lastRunAt!, 15 * 60_000);
	});

	it("is looked at as often as any other where GitHub doesn't let it be glanced at", async () => {
		world.engine.isHidden = true;
		assert.equal(await first(), 15);
	});
});

describe("what Factory knows by itself", () => {
	it("has the loop that takes moved work on look at once, and no loop that is off", async () => {
		const factory = await world.factory([]);
		const found = issue({ key: "acme/shop#12", kind: "pull", number: 12, state: "found" });
		const step = { key: found.key, from: "fixing", to: "found", when: "the session ended" } as const;
		const moved = { ...nothing, items: [found], steps: [{ ...step, only: "", by: "agent", note: "" }] } as const;
		world.says({ answer: moved }, { answer: { ...nothing, items: [found] } });
		await world.with(factory, (held, ctx) => held.switchLoop!({ loop: "review", on: true }, ctx));
		// Itself again, since it can take the work on.
		await comes("two looks", () => looks().length >= 2);
		await world.run(factory, "review", "its end", ran);
		assert.deepEqual(looks(), ["review", "review"]);
		assert.equal((await world.run(factory, "code", "the coding loop", () => true)).lastRunAt, null);
	});

	it("has every loop that is on look at once when the merge rule changes", async () => {
		const factory = await world.factory([]);
		await world.only(factory, "code");
		const first = await world.run(factory, "code", "its first look", ran);
		await world.with(factory, (held, ctx) => held.changeSettings!({ merge: "by-itself" }, ctx));
		await world.run(factory, "code", "another look", ({ lastRunAt }) => lastRunAt! > first.lastRunAt!);
		assert.deepEqual(looks(), ["code", "code"]);
	});
});
