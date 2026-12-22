// The repository's own setup before a session, on a real server: what the session is told of it, and what a failure
// holds up. The setup itself is played; `engine/provision.test.ts` runs real ones.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { until } from "@earendil-works/pi-roam/v1";
import { openNodeSqliteDatabase } from "@earendil-works/pi-roam/v1/server";
import { within } from "@earendil-works/pi-roam/v1/testing";
import { issue, nothing, SHOP, type Step, start, textOf, World } from "./kit.ts";

let world: World;
beforeEach(async () => {
	world = await World.open();
});
afterEach(async () => {
	assert.deepEqual(world?.server.errors, []);
	await world?.close();
});

const FAILED = {
	kind: "failed",
	why: ".factory/setup ended with code 3.\n\nPostgreSQL isn't here.",
	cause: "PostgreSQL isn't here.",
	log: "/srv/setup.log",
	isOwn: false,
	base: "c1",
} as const;

/** A factory that builds two issues, `agents` at a time. */
async function building(steps: readonly Step[] = ["Done."], agents = 1) {
	const factory = await world.factory(steps);
	await world.with(factory, (held, ctx) => held.changeSettings!({ agents }, ctx));
	for (const number of [7, 8]) mkdirSync(`${world.clones}/${number}`);
	const items = [7, 8].map((number) => issue({ key: `${SHOP}#${number}`, number }));
	const starts = items.map((item) =>
		start(item, { folder: `${world.clones}/${item.number}`, env: { FACTORY_NAME: "x" } }),
	);
	world.says({ answer: { ...nothing, items, actions: starts } }, { answer: { ...nothing, items } });
	await world.only(factory, "code");
	return factory;
}

type CardRow = Awaited<ReturnType<World["cards"]>>[number];

/** The text of a card, as the factory wrote it. */
function textIn({ input }: CardRow): string {
	assert.ok(typeof input === "object" && input !== null && "text" in input && typeof input.text === "string");
	return input.text;
}
/** All that the Inbox shows of a folded card. */
const firstLine = (card: CardRow) => textIn(card).split("\n")[0] ?? "";

type Factory = Awaited<ReturnType<typeof building>>;

/** Everything the first session was given, once both are made. */
async function given(factory: Factory): Promise<string> {
	const rows = await world.board(
		factory,
		"both sessions",
		(lines) => lines.length === 2 && lines.every(({ building: session }) => session !== null),
	);
	const entries = await world.transcript(rows[0]!.building!, "its first message", (now) =>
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
		assert.equal(firstLine(card!), "acme/shop: PostgreSQL isn't here.");
		assert.equal(await world.sessions(), 0);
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
		assert.match(
			firstLine(again),
			/^Tried again at \d\d:\d\d \S+: the same error\. acme\/shop: PostgreSQL isn't here\.$/,
		);
		assert.match(textIn(again), /Nothing had changed in the repository since the try before\./);
	});

	it("is repaired by an agent, if a person wants that: the rest waits, and starts once that is over", async () => {
		world.engine.setup = FAILED;
		const factory = await building();
		await waiting(factory);
		const [card] = await world.cards(1);
		const others = [7, 8].map((number) => issue({ key: `${SHOP}#${number}`, number }));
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

	it("takes its card back once it works again, whoever repaired it", async () => {
		const works = { kind: "ready", set: {}, log: "/srv/setup.log" } as const;
		world.engine.setup = async (folder) => {
			if (folder.endsWith("/7")) return FAILED;
			await world.cards(1);
			return works;
		};
		const factory = await building(["Done."], 2);
		await world.cards(1);
		world.engine.setup = works;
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

	it("asks again when it breaks after it worked, also where 0.0.1 was told to start without it", async () => {
		world.engine.setup = FAILED;
		const factory = await building();
		await waiting(factory);
		await world.settle((await world.cards(1))[0]!.request, "Start without it");
		await given(factory);
		// All that 0.0.1 knew of it.
		const store = await openNodeSqliteDatabase(join(world.server.dataDir, "server", "store.sqlite"));
		await store.exec(
			`UPDATE "souliane.factory.store:souliane.factory.repositories" SET "setupFailedAt" = 0, "setupUntil" = 0`,
		);
		await store.close();
		await world.restart();

		const next = async (number: number, setup: World["engine"]["setup"]) => {
			world.engine.setup = setup;
			mkdirSync(`${world.clones}/${number}`);
			const item = issue({ key: `${SHOP}#${number}`, number });
			const actions = [start(item, { folder: `${world.clones}/${number}` })];
			const over = [7, 8, 9].filter((each) => each < number);
			const items = [...over.map((each) => issue({ key: `${SHOP}#${each}`, number: each, state: "closed" })), item];
			world.says({ answer: { ...nothing, items, actions } }, { answer: { ...nothing, items } });
			await world.ran(factory, "code");
		};
		await next(9, { kind: "ready", set: {}, log: "/srv/setup.log" });
		await world.with(factory, (held, ctx) =>
			until(held.repositories!, ([row]) => row?.warnings.length === 0, within("no warning", ctx)),
		);
		await next(10, FAILED);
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
