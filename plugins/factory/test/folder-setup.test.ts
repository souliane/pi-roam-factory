// The repository's own setup before a session, on a real server: what the session is told of it, and what a failure
// holds up. The setup itself is played; `engine/provision.test.ts` runs real ones.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { Request, until } from "@earendil-works/pi-roam/v1";
import { openNodeSqliteDatabase } from "@earendil-works/pi-roam/v1/server";
import { within } from "@earendil-works/pi-roam/v1/testing";
import { comes } from "../../shared/test/comes.ts";
import type { Item } from "../engine/shapes.ts";
import { issue, issues, nothing, SHOP, type Step, start, textOf, type World, worldForEach } from "./kit.ts";

let world: World;
worldForEach((opened) => {
	world = opened;
});

const FAILED = {
	kind: "failed",
	why: ".factory/setup ended with code 3.\n\nPostgreSQL isn't here.",
	cause: "PostgreSQL isn't here.",
	log: "/srv/setup.log",
	isOwn: false,
	works: null,
	base: "c1",
} as const;

/** A factory that builds two issues. */
async function building(steps: readonly Step[] = ["Done."]) {
	const factory = await world.factory(steps);
	for (const number of [7, 8]) mkdirSync(`${world.clones}/${number}`);
	const items = issues(7, 8);
	const starts = items.map((item) =>
		start(item, { folder: `${world.clones}/${item.number}`, env: { FACTORY_NAME: "x" } }),
	);
	world.says({ answer: { ...nothing, items, actions: starts } }, { answer: { ...nothing, items } });
	await world.only(factory, "code");
	return factory;
}

/** A little longer than nothing starts in a repository whose setup failed. */
const HALF_AN_HOUR = 31 * 60_000;

type CardRow = Awaited<ReturnType<World["cards"]>>[number];

/** The text of a card, as the factory wrote it. */
function textIn({ input }: CardRow): string {
	assert.ok(typeof input === "object" && input !== null && "text" in input && typeof input.text === "string");
	return input.text;
}
/** All that the Inbox shows of a folded card. */
const firstLine = (card: CardRow) => textIn(card).split("\n")[0] ?? "";
const UNANSWERED = "If you do nothing, it is tried again by itself, and no agent starts there until it works.";

type Factory = Awaited<ReturnType<typeof building>>;

/** Everything one of the two sessions was given, once both are made; the first on the Board without `number`. */
async function given(factory: Factory, number?: number): Promise<string> {
	const rows = await world.board(
		factory,
		"both sessions",
		(lines) => lines.length === 2 && lines.every(({ building: session }) => session !== null),
	);
	const row = rows.find((each) => number === undefined || each.number === number)!;
	const entries = await world.transcript(row.building!, "its first message", (now) =>
		now.some((entry) => textOf(entry).includes("## The work")),
	);
	return entries.map(textOf).join("\n");
}

const waiting = (factory: Factory) =>
	world.board(
		factory,
		"both waiting for the setup",
		(lines) => lines.length === 2 && lines.every(({ waits }) => waits === "setup"),
	);

it("runs in each folder before its session, which is told and gets what it set", async () => {
	world.engine.setup = {
		kind: "ready",
		set: { DATABASE_URL: "postgres://x", FACTORY_NAME: "other" },
		log: "/srv/setup.log",
	};
	const factory = await building([
		{ tool: "bash", input: { command: 'echo "[$DATABASE_URL $FACTORY_NAME]"' } },
		"Done.",
	]);
	const text = await given(factory);
	assert.match(text, /`\.factory\/setup` ran in your folder: what it makes is ready/);
	assert.deepEqual(
		[...world.engine.prepared].sort((a, b) => a.localeCompare(b)),
		[`${world.clones}/7`, `${world.clones}/8`],
	);
	const [line] = await world.board(factory, "the lines", () => true);
	const entries = await world.transcript(line!.building!, "the shell's words", (now) =>
		now.some((entry) => textOf(entry).includes("[postgres")),
	);
	assert.ok(entries.some((entry) => textOf(entry).includes("[postgres://x x]")));
});

describe("a setup that fails", () => {
	it("starts nothing in its repository, counts no try and asks once", async () => {
		world.engine.setup = FAILED;
		const factory = await building();
		await waiting(factory);
		const [card] = await world.cards(1);
		assert.equal(firstLine(card!), `acme/shop: PostgreSQL isn't here. ${UNANSWERED}`);
		assert.equal(await world.made(), 0);
		assert.deepEqual(
			world.asked().flatMap(({ input }) => input.runs),
			[],
		);

		world.engine.setup = { kind: "none" };
		await world.settle(card!.request, "Try again");
		await given(factory);
		await world.cards(0);
	});

	it("says first that it was tried again, when somebody pressed Try again and nothing is better", async () => {
		world.engine.setup = FAILED;
		const factory = await building();
		await waiting(factory);
		const [card] = await world.cards(1);
		await world.settle(card!.request, "Try again");
		let again = card;
		while (again === undefined || again.request === card!.request) [again] = await world.cards(1);
		assert.equal(
			firstLine(again).replace(/^Tried again at \d\d:\d\d \S+: /, ""),
			`the same error. acme/shop: PostgreSQL isn't here. ${UNANSWERED}`,
		);
		assert.match(firstLine(again), /^Tried again at \d\d:\d\d /);
		assert.match(textIn(again), /Nothing had changed in the repository since the try before\./);
	});

	it("is repaired by an agent, if a person wants that: the rest waits, and starts once that is over", async () => {
		world.engine.setup = FAILED;
		const factory = await building();
		await waiting(factory);
		const [card] = await world.cards(1);
		const others = issues(7, 8);
		await world.settle(card!.request, "Let an agent repair it");
		const [ticket] = await world.with(factory, async (held, ctx) => {
			const { rows } = await until(held.tickets!, (now) => now.rows.length > 0, within("the ticket", ctx));
			return rows;
		});
		assert.match(ticket!.text, /What it said:\n\n\.factory\/setup ended with code 3\.\n\nPostgreSQL isn't here\.$/);

		const branch = "factory/repair";
		const key = `${SHOP}#ticket:${ticket!.ticket}`;
		const repair = issue({ key, kind: "ticket", number: null, url: null, title: ticket!.title, branch });
		mkdirSync(`${world.clones}/repair`);
		world.says(
			{
				answer: {
					...nothing,
					items: [...others, repair],
					actions: [start(repair, { folder: `${world.clones}/repair` })],
				},
			},
			{ answer: { ...nothing, items: [...others, repair] } },
		);
		await world.with(factory, (held, ctx) => held.runNow!({ loop: "code" }, ctx));
		const lines = await world.board(factory, "its session", (rows) => rows.some(({ building: at }) => at !== null));
		assert.deepEqual(lines.map((line) => [line.key === key, line.waits]).sort(), [
			[false, "setup"],
			[false, "setup"],
			[true, null],
		]);
		const session = lines.find((line) => line.key === key)!.building!;
		const entries = await world.transcript(session, "its first message", (now) =>
			now.some((entry) => textOf(entry).includes("## The work")),
		);
		assert.match(entries.map(textOf).join("\n"), /This work is to repair it/);
		await world.cards(0);

		world.engine.setup = { kind: "ready", set: {}, log: "/srv/setup.log" };
		world.says({ answer: { ...nothing, items: [...others, { ...repair, state: "merged" }] } });
		await world.with(factory, (held, ctx) => held.runNow!({ loop: "code" }, ctx));
		await world.board(
			factory,
			"all sessions",
			(rows) => rows.length === 3 && rows.every(({ building: at }) => at !== null),
		);
		const [checked] = await world.with(factory, (held, ctx) => until(held.repositories!, () => true, ctx));
		assert.deepEqual(checked!.warnings, []);
	});

	it("is repaired by an agent with a person's own words, which go with the line of the repair and no other button", async () => {
		world.engine.setup = FAILED;
		const factory = await building();
		await waiting(factory);
		const [card] = await world.cards(1);
		const press = (choice: string) =>
			world.as(async (ctx) =>
				(await ctx.get(Request, { request: card!.request })).answer!(
					{ answer: { choice, words: "Use SQLite." } },
					ctx,
				),
			);
		for (const choice of ["Try again", "Start without it"])
			await assert.rejects(press(choice), /can't be pressed: nobody would read them/);

		await press("Let an agent repair it");

		const repairs = () =>
			world.asked().some(({ input }) => input.items.some(({ wishes }) => wishes?.includes("Use SQLite.")));
		await comes("a repair", repairs);
		await world.cards(0);
	});

	it("holds nobody up when it works on the default branch: a card and a hold go, and its session is told to merge", async () => {
		const works = { on: "main", isDefault: true, isMissing: true };
		world.engine.setup = FAILED;
		const factory = await building();
		await waiting(factory);
		await world.cards(1);
		world.engine.setup = async () => {
			world.engine.setup = { kind: "none" };
			return { ...FAILED, isOwn: true, works };
		};
		world.pass(HALF_AN_HOUR);
		// #8 starts, too, without another half hour.
		const text = await given(factory, 7);
		await world.cards(0);
		assert.match(text, /fails in your folder, and works on `main`.*Merge `origin\/main` first.*FACTORY_ENV/s);
	});

	it("on a pull request of ours starts no review: the engine hears why, and no try is counted", async () => {
		const works = { on: "main", isDefault: true, isMissing: true };
		world.engine.setup = { ...FAILED, isOwn: true, works };
		const factory = await world.factory(["Done."]);
		const item = issue({ key: `${SHOP}#12`, kind: "pull", number: 12, state: "reviewing", head: "0a1b2c3d" });
		const facts = { base: "main", is_ours: true, outsider: false };
		const review = start(item, {
			task: "review",
			title: "Review #12",
			branch: null,
			head: item.head,
			folder: world.clones,
			facts,
		});
		world.says(
			{ answer: { ...nothing, items: [item], actions: [review] } },
			{ answer: { ...nothing, items: [{ ...item, state: "findings" }] } },
		);
		await world.only(factory, "review");
		const [told] = (await world.told(1)) as { ended: string; report: unknown; setupFails: string }[];
		assert.deepEqual([told!.ended, told!.report], ["failed", null]);
		assert.match(
			told!.setupFails,
			/works on main, which it doesn't have as that is now: merge main into it first\.$/,
		);
		assert.deepEqual([await world.made(), world.engine.prepared], [0, [world.clones]]);
		await world.cards(0);
	});

	it("that works after all in the folder of its repair starts no session: the engine hears that", async () => {
		world.engine.setup = { kind: "ready", set: {}, log: "/srv/setup.log" };
		const factory = await world.factory(["Done."]);
		const item = issue({ key: `${SHOP}#12`, kind: "pull", number: 12, state: "fixing", head: "0a1b2c3d" });
		const facts = { base: "main", only_setup: true };
		const repair = start(item, { task: "ship", title: "Repair #12", head: item.head, folder: world.clones, facts });
		world.says(
			{ answer: { ...nothing, items: [item], actions: [repair] } },
			{ answer: { ...nothing, items: [{ ...item, state: "found" }] } },
		);
		await world.only(factory, "ship");
		const told = { key: item.key, task: "ship", head: item.head, ended: "finished", report: null, setupWorks: true };
		assert.deepEqual([await world.told(1), await world.made()], [[told], 0]);
	});

	it("takes its card back once it works again, whoever repaired it", async () => {
		world.engine.setup = FAILED;
		const factory = await building();
		await waiting(factory);
		await world.cards(1);
		world.engine.setup = { kind: "ready", set: {}, log: "/srv/setup.log" };
		world.pass(HALF_AN_HOUR);
		await world.cards(0);
		await given(factory);
	});

	it("doesn't stop the agents once a person says so, who are told", async () => {
		world.engine.setup = FAILED;
		const factory = await building();
		await waiting(factory);
		const [card] = await world.cards(1);
		await world.settle(card!.request, "Start without it");
		assert.match(await given(factory), /ran in your folder and failed/);
		await world.cards(0);
	});

	// Two sessions, one after the other: a busy machine needs longer than other tests get.
	it("asks again when it breaks after it worked, also where 0.0.1 was told to start without it", {
		timeout: 600_000,
	}, async () => {
		const factory = await world.factory(["Done."]);
		await world.only(factory, "code");
		// All that 0.0.1 knew of it after "Start without it".
		const store = await openNodeSqliteDatabase(join(world.server.dataDir, "server", "store.sqlite"));
		await store.exec(
			`UPDATE "souliane.factory.store:souliane.factory.repositories" SET "setupFailedAt" = 0, "setupUntil" = 0, ` +
				`"withoutSetup" = 1, "warnings" = '{"setup":[{"text":"It fails.","url":null}]}'`,
		);
		await store.close();
		await world.restart();

		const next = async (item: Item, over: readonly Item[], setup: World["engine"]["setup"]) => {
			world.engine.setup = setup;
			mkdirSync(`${world.clones}/${item.number}`);
			const actions = [start(item, { folder: `${world.clones}/${item.number}` })];
			const items = [...over.map((each) => ({ ...each, state: "closed" as const })), item];
			world.says({ answer: { ...nothing, items, actions } }, { answer: { ...nothing, items } });
			await world.ran(factory, "code");
		};
		const warned = (count: number) =>
			world.with(factory, (held, ctx) =>
				until(held.repositories!, ([row]) => row?.warnings.length === count, within(`${count} warnings`, ctx)),
			);
		const [first, second] = issues(9, 10) as [Item, Item];
		await warned(1);
		await next(first, [], { kind: "ready", set: {}, log: "/srv/setup.log" });
		await warned(0);
		// The machine gets the next agent only then.
		await world.told(1);
		await next(second, [first], FAILED);
		await world.cards(1);
	});

	it("says that the agent who repairs it needs the coding loop", async () => {
		world.engine.setup = FAILED;
		const factory = await building();
		await waiting(factory);
		const [card] = await world.cards(1);
		await world.with(factory, (held, ctx) => held.switchLoop!({ loop: "code", on: false }, ctx));
		await world.settle(card!.request, "Let an agent repair it");
		await world.with(factory, (held, ctx) =>
			until(
				held.repositories!,
				([row]) => /switch Coding on/.test(row?.warnings[0]?.text ?? ""),
				within("what it waits for", ctx),
			),
		);
	});

	it("doesn't stop a session whose branch changed the setup itself", async () => {
		world.engine.setup = { ...FAILED, isOwn: true };
		const factory = await building();
		assert.match(await given(factory), /Where this branch changed it, repair it/);
		await world.cards(0);
	});
});
