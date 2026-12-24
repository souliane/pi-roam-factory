// On a real server: what only GitHub knows brings a loop to look, what Factory knows by itself does so at once, and while
// little is left of GitHub's allowance the factory says so.
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { setTimeout as pause } from "node:timers/promises";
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

/** Waits until `count` more glances were asked for. */
async function glances(count: number): Promise<void> {
	const until = world.engine.glanced + count;
	while (world.engine.glanced < until) await pause(100);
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
		const warned = (count: number) =>
			world.with(factory, async (held, ctx) => {
				const said = (await held.repositories!.value).flatMap(({ warnings }) => warnings.map(({ text }) => text));
				if (said.filter((text) => text === LITTLE).length === count) return true;
				await pause(100, undefined, { signal: ctx.abortSignal });
				return false;
			});
		while (!(await warned(1)));
		const asked = world.engine.glanced;
		await pause(20_000);
		assert.equal(world.engine.glanced, asked, "no glance while it rests");

		world.engine.isAllowanceLow = false;
		await world.restart();
		while (!(await warned(0)));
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

describe("what Factory knows by itself", () => {
	it("has the loop that takes moved work on look at once, and no loop that is off", async () => {
		const factory = await world.factory([]);
		const found = issue({ key: "acme/shop#12", kind: "pull", number: 12, state: "found" });
		const step = { key: found.key, from: "fixing", to: "found", when: "the session ended" } as const;
		const moved = { ...nothing, items: [found], steps: [{ ...step, only: "", by: "agent", note: "" }] } as const;
		world.says({ answer: moved }, { answer: { ...nothing, items: [found] } });
		await world.with(factory, (held, ctx) => held.switchLoop!({ loop: "review", on: true }, ctx));
		// Itself again, since it can take the work on.
		while (looks().length < 2) await pause(50);
		await world.run(factory, "review", "its end", ran);
		assert.deepEqual(looks(), ["review", "review"]);
		assert.equal((await world.run(factory, "code", "the coding loop", () => true)).lastRunAt, null);
	});

	it("has every loop that is on look at once when there is room for more agents", async () => {
		const factory = await world.factory([]);
		await world.only(factory, "code");
		const first = await world.run(factory, "code", "its first look", ran);
		await world.with(factory, (held, ctx) => held.changeSettings!({ agents: 3 }, ctx));
		await world.run(factory, "code", "another look", ({ lastRunAt }) => lastRunAt! > first.lastRunAt!);
		assert.deepEqual(looks(), ["code", "code"]);
	});
});
