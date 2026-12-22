// Loops of one's own on a real server with the scripted model: from their time to the document and the Inbox, what a
// failure and a restart do, and what is left of older runs.
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
	BACKGROUND_CONTEXT as context,
	type JsonObject,
	Request,
	type SessionId,
	until,
	Workspace,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { DocumentKind } from "@earendil-works/pi-roam/v1/markdown-documents";
import { Things } from "@earendil-works/pi-roam/v1/server";
import { SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import { within } from "@earendil-works/pi-roam/v1/testing";
import type { FactoryId } from "../contract.ts";
import type { NewOwnLoop, OwnLoop, OwnLoopId } from "../own-loops.ts";
import { archiveSession } from "../session-end.ts";
import { giveName, makeSession } from "../session-run.ts";
import { resultsOf, type Step, textOf, World } from "./kit.ts";

let world: World;
const realNow = Date.now;
beforeEach(async () => {
	world = await World.open();
});
afterEach(async () => {
	Date.now = realNow;
	assert.deepEqual(world?.server.errors, []);
	await world?.close();
});

const handIn = (input: JsonObject): Step => ({ tool: "souliane__factory__result__hand_in", input });
const DAILY = { kind: "days", days: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"], at: "07:00" } as const;

/** A factory without a repository, and one own loop in it. */
async function withLoop(steps: readonly Step[], change: Partial<NewOwnLoop> = {}) {
	const factory = await world.factory(steps, []);
	const { model } = await world.with(factory, (held, ctx) => until(held.settings!, () => true, ctx));
	const when = { ...DAILY, days: [...DAILY.days], zone: "UTC" };
	const made = { name: "Press review", when, instruction: "Read the news.", model, ...change };
	return { factory, loop: await world.addOwnLoop({ factory }, made) };
}

type At = { readonly factory: FactoryId; readonly loop: OwnLoopId };

/** The loop once `done` passes. */
function seen({ factory, loop }: At, what: string, done: (loop: OwnLoop) => boolean): Promise<OwnLoop> {
	const one = (loops: readonly OwnLoop[]) => loops.find((each) => each.loop === loop);
	return world.with(factory, async (held, ctx) => {
		const passes = (loops: readonly OwnLoop[]) => {
			const row = one(loops);
			return row !== undefined && done(row);
		};
		return one(await until(held.ownLoops!, passes, within(what, ctx)))!;
	});
}

/** Runs the loop now and waits for the run's end. */
async function ran(at: At): Promise<OwnLoop> {
	const before = (await seen(at, "the loop", () => true)).lastRunAt ?? 0;
	await world.with(at.factory, (held, ctx) => held.runOwnLoop!({ loop: at.loop }, ctx));
	return seen(at, "the end of a run", ({ running, lastRunAt }) => !running && (lastRunAt ?? 0) > before);
}

const remains = (session: SessionId) =>
	world.server.host.root(
		async (ctx) => (await (await ctx.get(Things, {})).archivedOf({ workspaces: [session] }, ctx))[0]?.archived,
		context,
	);

async function archived(session: SessionId): Promise<void> {
	while ((await remains(session)) !== true) await new Promise((done) => setTimeout(done, 50));
}

describe("a run", () => {
	it("keeps its result as a document, tells the person, and gives it to the next run", async () => {
		const at = await withLoop([
			handIn({ title: "Tuesday: a new Python", text: "# News\n\nPython 3.15 is out." }),
			"Done.",
		]);
		const first = await ran(at);
		assert.equal(first.failure, null);
		const [result] = first.results;
		assert.equal(result!.title, "Tuesday: a new Python");

		const [card] = await world.cards(1);
		const read = await world.as(async (ctx) => {
			const document = await ctx.get(DocumentKind.contract, { workspace: world.pi, thing: result!.document! });
			await until(document.state, () => document.readText !== undefined, within("the document", ctx));
			return document.readText!({}, ctx);
		});
		assert.equal(read.markdown, "# News\n\nPython 3.15 is out.");
		await world.as(async (ctx) => (await ctx.get(Request, { request: card!.request })).answer!({ answer: {} }, ctx));

		const second = await ran(at);
		assert.equal(second.results.length, 2);
		await world.cards(1);
		const entries = await world.transcript(second.session!, "its first message", (now) => now.length > 0);
		assert.ok(entries.some((entry) => textOf(entry).includes("Python 3.15 is out.")));
		await archived(first.session!);
		assert.equal(await remains(second.session!), false);
	});

	it("with nothing new says so on its line, and nowhere else", async () => {
		const at = await withLoop([handIn({ title: "Nothing today", text: "", nothing_new: true }), "Done."]);
		const { failure, results } = await ran(at);
		assert.equal(failure, null);
		assert.deepEqual(
			results.map(({ title, document }) => [title, document]),
			[["Nothing today", null]],
		);
		await world.cards(0);
	});

	it("without a result shows why, and is told once however often it happens", async () => {
		const at = await withLoop(["I forgot."]);
		const first = await ran(at);
		assert.equal(first.failure!.text, "Its session ended without handing in a result.");
		assert.deepEqual(first.results, []);
		await ran(at);
		await world.cards(1);
	});

	it("that a person stopped is told to nobody, and the next failure is", async () => {
		const at = await withLoop([{ tool: "bash", input: { command: "sleep 6" } }, "I forgot."]);
		await world.with(at.factory, (held, ctx) => held.runOwnLoop!({ loop: at.loop }, ctx));
		const { session } = await seen(at, "its session", (loop) => loop.session !== null);
		await world.transcript(session!, "its work", (now) => now.some(({ kind }) => kind === "pi.assistant"));
		await world.server.host.root(async (ctx) => {
			const control = await ctx.get(SessionControl, { session: session! });
			while (!(await control.stop({}, ctx)).stopped) await new Promise((done) => setTimeout(done, 50));
		}, context);
		const stopped = await seen(at, "its end", ({ running }) => !running);
		assert.equal(stopped.failure!.text, "Its session was stopped by a person.");
		await world.cards(0);
		await ran(at);
		await world.cards(1);
	});

	it("that waits for an answer says so, and ends when the next time comes", async () => {
		const code = 'return await tools.souliane__inbox__questions__ask({ question: "Which subjects?" });';
		const at = await withLoop([{ tool: "codemode", input: { code } }, "I wait."], {
			when: { kind: "every", minutes: 30 },
			on: true,
		});
		const { session, running } = await seen(at, "the question", ({ waits }) => waits);
		assert.equal(running, true);
		Date.now = () => realNow() + 40 * 60_000;
		const next = await seen(at, "the next run", (loop) => loop.session !== session && loop.session !== null);
		assert.equal(next.failure!.text, "Its session waited for an answer until the loop's next time came.");
	});

	it("is one at a time, however often it is asked for", async () => {
		const at = await withLoop([
			{ tool: "bash", input: { command: "sleep 3" } },
			handIn({ title: "T", text: "t" }),
			"Done.",
		]);
		const run = () => world.with(at.factory, (held, ctx) => held.runOwnLoop!({ loop: at.loop }, ctx));
		await Promise.all([run(), run()]);
		await seen(at, "its session", ({ session }) => session !== null);
		await run();
		await seen(at, "its end", ({ running }) => !running);
		assert.equal(await world.sessions(), 1);
	});

	it("goes on after a restart, in the same session", async () => {
		const at = await withLoop([
			{ tool: "bash", input: { command: "sleep 4" } },
			handIn({ title: "T", text: "t" }),
			"Done.",
		]);
		await world.with(at.factory, (held, ctx) => held.runOwnLoop!({ loop: at.loop }, ctx));
		const before = await seen(at, "its session", ({ session }) => session !== null);
		await world.restart();
		const after = await seen(at, "its end", ({ running }) => !running);
		assert.equal(after.session, before.session);
		assert.equal(after.results.length, 1);
		await world.cards(1);
	});

	it("is stopped when its loop is removed", async () => {
		const at = await withLoop([{ tool: "bash", input: { command: "sleep 60" } }, "Done."]);
		await world.with(at.factory, (held, ctx) => held.runOwnLoop!({ loop: at.loop }, ctx));
		const { session } = await seen(at, "its session", (loop) => loop.session !== null);
		await world.with(at.factory, (held, ctx) => held.removeOwnLoop!({ loop: at.loop }, ctx));
		await archived(session!);
		await world.cards(0);
	});

	it("may not write a ticket", async () => {
		const factory = await world.factory([]);
		const input = { factory, title: "T", text: "t", repositories: "all" };
		const code = `return await tools.souliane__factory__factory__create_ticket(${JSON.stringify(input)})`;
		const at = await withLoop([{ tool: "codemode", input: { code } }, "Done."]);
		const { session } = await ran(at);
		const entries = await world.transcript(session!, "the refusal", (now) => resultsOf(now).length > 0);
		assert.match(resultsOf(entries)[0]!, /closed to this session/);
	});
});

describe("the times", () => {
	it("that passed while the server was down are made up once", async () => {
		const at = await withLoop([handIn({ title: "T", text: "t" }), "Done."], {
			when: { kind: "every", minutes: 30 },
			on: true,
		});
		const first = await seen(
			at,
			"the first run, at once",
			({ running, lastRunAt }) => !running && lastRunAt !== null,
		);
		Date.now = () => realNow() + 4 * 60 * 60_000;
		await world.restart();
		const second = await seen(at, "one more", ({ running, lastRunAt }) => !running && lastRunAt! > first.lastRunAt!);
		assert.equal(Math.round((second.nextRunAt! - second.lastRunAt!) / 60_000), 30);
		assert.equal(second.results.length, 2);
	});

	it("are off with the preset Off, and no other preset touches them", async () => {
		const at = await withLoop([], { on: true });
		const preset = () => world.with(at.factory, (held, ctx) => until(held.preset!, () => true, ctx));
		const choose = (preset: string) => world.with(at.factory, (held, ctx) => held.choosePreset!({ preset }, ctx));
		assert.equal(await preset(), null);
		await choose("working");
		assert.equal((await seen(at, "the loop", () => true)).on, true);
		assert.equal(await preset(), "working");
		await choose("off");
		const off = await seen(at, "the loop", () => true);
		assert.deepEqual([off.on, off.nextRunAt, await preset()], [false, null, "off"]);
		await choose("reviews");
		assert.equal((await seen(at, "the loop", () => true)).on, false);
	});

	it("follow a change, and a zone nobody knows is refused", async () => {
		const at = await withLoop([], { on: true });
		const change = (zone: string) =>
			world.with(at.factory, (held, ctx) => {
				const when = { ...DAILY, days: [...DAILY.days], at: "09:00", zone };
				return held.changeOwnLoop!({ loop: at.loop, change: { when } }, ctx);
			});
		await change("UTC");
		const { nextRunAt } = await seen(at, "the loop", () => true);
		assert.match(new Date(nextRunAt!).toISOString(), /T09:00:00/);
		await assert.rejects(change("Europe/Atlantis"), /no time zone/);
	});
});

describe("a session somebody wrote in", () => {
	/** A run whose session a person wrote in after its end. */
	async function written() {
		const at = await withLoop([handIn({ title: "T", text: "t" }), "Done.", "You're welcome."]);
		const session = (await ran(at)).session!;
		return { at, session };
	}
	const write = async (session: SessionId) => {
		await world.say(session, "Thank you, what about Rust?");
		await world.transcript(session, "the answer", (now) => now.some((entry) => textOf(entry).includes("welcome")));
	};
	/** Days go by, and the clean-up looks again. */
	async function later(at: At): Promise<void> {
		Date.now = () => realNow() + 5 * 86_400_000;
		await world.restart();
		const other = (await ran(at)).session!;
		await ran(at);
		await archived(other);
	}

	it("stays in the lists when the next run is over", async () => {
		const { at, session } = await written();
		await write(session);
		const second = (await ran(at)).session!;
		await ran(at);
		await archived(second);
		assert.equal(await remains(session), false);
	});

	it("isn't deleted when they put it away themselves", async () => {
		const { at, session } = await written();
		await write(session);
		await archiveSession(world.server.host, session, context);
		await ran(at);
		await later(at);
		assert.equal(await remains(session), true);
	});

	it("isn't deleted when they took it out of the archive for that and put it back", async () => {
		const { at, session } = await written();
		const untouched = (await ran(at)).session!;
		await archived(session);
		await ran(at);
		await archived(untouched);
		await world.as(async (ctx) => {
			const pi = await ctx.get(Workspace, { workspace: world.pi });
			await until(pi.state, () => withTicks(pi, "move") !== undefined, within("Move in Pi", ctx));
			await withTicks(pi, "move")!.archiveWorkspace({ workspace: session, archived: false }, ctx);
		});
		await write(session);
		await archiveSession(world.server.host, session, context);
		await later(at);
		while ((await remains(untouched)) !== undefined) await new Promise((done) => setTimeout(done, 50));
		assert.equal(await remains(session), true);
	});
});

it("a run finds the session it made before a crash, and gives it its name", async () => {
	const factory = await world.factory([]);
	const { model } = await world.with(factory, (held, ctx) => until(held.settings!, () => true, ctx));
	const asked = {
		person: world.owner.person,
		workspace: world.pi,
		title: "Press review",
		location: null,
		model,
		run: "01a29d8b-3be4",
	};
	const { host } = world.server;
	await host.root(async (ctx) => {
		const first = await makeSession(host, asked, ctx);
		assert.equal(await makeSession(host, asked, ctx), first);
		assert.notEqual(await makeSession(host, { ...asked, run: "another" }, ctx), first);
		await giveName(host, asked, first, ctx);
		const place = await ctx.get(Workspace, { workspace: first });
		assert.equal((await until(place.info, ({ name }) => !name.includes("["), ctx)).name, "Press review");
	}, context);
});
