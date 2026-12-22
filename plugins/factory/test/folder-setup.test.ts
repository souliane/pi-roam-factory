// The repository's own setup before a session, on a real server: what the session is told of it, and what a failure
// holds up. The setup itself is played; `engine/provision.test.ts` runs real ones.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { afterEach, beforeEach, describe, it } from "node:test";
import { issue, nothing, SHOP, type Step, start, textOf, World } from "./kit.ts";

let world: World;
beforeEach(async () => {
	world = await World.open();
});
afterEach(async () => {
	assert.deepEqual(world?.server.errors, []);
	await world?.close();
});

const FAILED = { kind: "failed", why: "PostgreSQL isn't here.", log: "/srv/setup.log", isOwn: false } as const;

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

	it("doesn't stop a session whose branch changed the setup itself", async () => {
		world.engine.setup = { ...FAILED, isOwn: true };
		const factory = await building();
		assert.match(await given(factory), /Where this branch changed it, repair it/);
		await world.cards(0);
	});
});
