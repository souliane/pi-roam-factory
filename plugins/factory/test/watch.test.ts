// On a real server: what only GitHub knows brings a loop to look, what Factory knows by itself does so at once, and while
// little is left of GitHub's allowance, or it refuses, the factory holds back and says so.
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { setTimeout as pause } from "node:timers/promises";
import { comes } from "../../shared/test/comes.ts";
import type { FactoryId } from "../contract.ts";
import { ASKS_FOR_A_PAUSE, Trouble } from "../engine/trouble.ts";
import { issue, nothing, type Run, SHOP, World } from "./kit.ts";

let world: World;
beforeEach(async () => {
	world = await World.open();
});
afterEach(async () => {
	assert.deepEqual(world?.server.errors, []);
	await world?.close();
});

const ASKED_LESS =
	"GitHub wants to be asked less often for now, so Factory looks for news less often until that is over.";

/** The ticks that began, by their loop. */
const looks = () =>
	world
		.asked()
		.filter(({ at }) => at === "start")
		.map(({ input }) => input.loop);

const ran = ({ running, lastRunAt }: Run) => !running && lastRunAt !== null;

/** Whether `count` repositories of the factory say that it holds back. */
const warned = (factory: FactoryId, count: number) =>
	world.with(factory, async (held, ctx) => {
		const said = (await held.repositories!.value).flatMap(({ warnings }) => warnings.map(({ text }) => text));
		if (said.filter((text) => text === ASKED_LESS).length === count) return true;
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

		world.engine.shows = { ...world.engine.shows, code: 1 };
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

describe("the open issues without the label", () => {
	const said = (count: number) => `Open issues without the label in ${SHOP}: ${count}`;

	const shows = (unlabelled: number) => {
		world.engine.shows = { ...world.engine.shows, unlabelled };
	};

	const row = (factory: FactoryId) => world.with(factory, async (held) => (await held.repositories!.value)[0]!);

	const says = (factory: FactoryId, line: string | null) =>
		comes(`the repository to say ${line}`, async () => (await row(factory)).unlabelled === line);

	/** A factory whose repository has 12 of them, after its first look. */
	async function havingTwelve(): Promise<FactoryId> {
		shows(12);
		const factory = await world.factory([]);
		await world.only(factory, "code");
		await world.run(factory, "code", "its first look", ran);
		await says(factory, said(12));
		return factory;
	}

	it("are counted in a sentence of their own, which is no warning and no news for a loop", async () => {
		const factory = await havingTwelve();
		assert.deepEqual((await row(factory)).warnings, []);
		shows(11);
		await says(factory, said(11));
		shows(0);
		await says(factory, null);
		await glances(1);
		assert.deepEqual(looks(), ["code"]);
	});

	for (const [trouble, what] of [
		["isSilent", "doesn't answer"],
		["isHidden", "doesn't show the repository"],
	] as const)
		it(`keep their number while GitHub ${what}`, async () => {
			const factory = await havingTwelve();
			shows(3);
			world.engine[trouble] = true;
			await glances(2);
			assert.equal((await row(factory)).unlabelled, said(12));
			world.engine[trouble] = false;
			await says(factory, said(3));
		});

	it("have no sentence once all loops are off", async () => {
		const factory = await havingTwelve();
		await world.with(factory, (held, ctx) => held.choosePreset!({ preset: "off" }, ctx));
		await says(factory, null);
		assert.deepEqual(looks(), ["code"]);
	});

	it("are said beside a pause that GitHub asks for, and go with the loops during it", async () => {
		world.engine.isAllowanceLow = true;
		const factory = await havingTwelve();
		assert.deepEqual(
			(await row(factory)).warnings.map(({ text }) => text),
			[ASKED_LESS],
		);
		await world.with(factory, (held, ctx) => held.choosePreset!({ preset: "off" }, ctx));
		await says(factory, null);
	});
});

describe("where GitHub refuses for having been asked too much", () => {
	const [BAKERY, BOOKS] = ["acme/bakery", "acme/books"];
	const ALL = [SHOP, BAKERY, BOOKS];
	const lookAt = (factory: FactoryId, repository: string) =>
		world.with(factory, (held, ctx) => held.runNow!({ loop: "code", repository }, ctx));

	/** Three repositories, each checked and looked at once; then a look meets the refusal while the glance is answered. */
	async function refusedLook(): Promise<FactoryId> {
		// What a check warns of has it repeated after five minutes.
		world.engine.warnings = [{ text: "Something to put right.", url: null }];
		const factory = await world.factory([], ALL);
		await world.only(factory, "code");
		for (const repository of ALL) await world.run(factory, "code", "its first look", ran, repository);
		await comes("the first checks", () => world.engine.checked.length === ALL.length);
		world.says({ trouble: { text: ASKS_FOR_A_PAUSE, retry: true } });
		await lookAt(factory, SHOP);
		await world.run(factory, "code", "the refusal", ({ failure }) => failure?.text === ASKS_FOR_A_PAUSE);
		while (!(await warned(factory, ALL.length)));
		return factory;
	}

	it("holds all back where a look meets it, but not what a person presses, and goes on by itself", async () => {
		const factory = await refusedLook();
		const before = looks().length;

		// News everywhere, and checks that are old enough to be repeated, while it still holds back.
		world.engine.shows = { ...world.engine.shows, code: 1 };
		world.pass(5.2 * 60_000);
		await glances(2);
		assert.ok(looks().length <= before + 1, `${looks().length - before} looks`);
		assert.equal(world.engine.checked.length, ALL.length, "no check is repeated");
		assert.equal(await warned(factory, ALL.length), true, "also after the next glances");

		const pressed = Date.now();
		await lookAt(factory, BOOKS);
		const since = (time: number) => (run: Run) => ran(run) && run.lastRunAt! >= time;
		await world.run(factory, "code", "the look a person asked for", since(pressed), BOOKS);

		world.says({ answer: nothing });
		world.engine.warnings = [];
		world.pass(10 * 60_000);
		const over = since(Date.now());
		for (const repository of ALL) await world.run(factory, "code", "a good look", over, repository);
		await comes("the checks repeated", () => world.engine.checked.length === 2 * ALL.length);
		while (!(await warned(factory, 0)));
	});

	it("holds back where a check meets it, and repeats that check only once it is over", async () => {
		const factory = await world.factory([]);
		await comes("the first check", () => world.engine.checked.length === 1);
		world.engine.warnings = new Trouble(ASKS_FOR_A_PAUSE, { retry: true });
		await world.with(factory, (held, ctx) => held.checkRepository!({ repository: SHOP }, ctx));
		while (!(await warned(factory, 1)));

		// Old enough for a failed check to be tried again, which the store's next look at its clock would do.
		world.pass(2 * 60_000);
		await pause(7000);
		assert.equal(world.engine.checked.length, 2);

		world.engine.warnings = [];
		world.pass(5 * 60_000);
		await comes("the check repeated", () => world.engine.checked.length === 3);
		while (!(await warned(factory, 0)));
	});

	it("holds nothing back for another failure", async () => {
		const factory = await world.factory([]);
		world.says({ trouble: { text: "GitHub said: gh: Bad Gateway (HTTP 502)", retry: true } });
		await world.only(factory, "code");
		await world.run(factory, "code", "the failure", ({ failure }) => failure !== null);
		await world.with(factory, (held, ctx) => held.switchLoop!({ loop: "review", on: true }, ctx));
		await world.run(factory, "review", "a look that nobody asked for", ran);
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
		world.engine.shows = { ...world.engine.shows, code: 1 };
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
