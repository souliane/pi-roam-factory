// Loops of one's own on a real server with the scripted model: from their time to the document and the Inbox, what a
// failure and a restart do, and what is left of older runs.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
	BACKGROUND_CONTEXT as context,
	type FolderPath,
	Request,
	type SessionId,
	until,
	Workspace,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { DocumentKind } from "@earendil-works/pi-roam/v1/markdown-documents";
import { Things } from "@earendil-works/pi-roam/v1/server";
import { MachineConnections, reachMachine } from "@earendil-works/pi-roam/v1/server/environments";
import { SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import { within } from "@earendil-works/pi-roam/v1/testing";
import { giveName, makeSession } from "../../shared/session.ts";
import { archiveSession } from "../../shared/session-end.ts";
import { type Loop, LoopsKind } from "../contract.ts";
import { type At, DAILY, handIn, playedGitHub, resultsOf, textOf, World } from "./kit.ts";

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

/** A model's answer that breaks off. */
const NO_ANSWER = "\u0001call nothing {";

const DAILY_AT_SEVEN = { ...DAILY, days: [...DAILY.days], zone: "UTC" };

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
		const at = await world.loop([
			handIn({ title: "Tuesday: a new Python", text: "# News\n\nPython 3.15 is out." }),
			"Done.",
		]);
		const first = await world.ran(at);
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

		const second = await world.ran(at);
		assert.equal(second.results.length, 2);
		await world.cards(1);
		const entries = await world.transcript(second.session!, "its first message", (now) => now.length > 0);
		assert.ok(entries.some((entry) => textOf(entry).includes("Python 3.15 is out.")));
		await archived(first.session!);
		assert.equal(await remains(second.session!), false);
	});

	it("has a folder of its own for its files, which goes when the run ends", async () => {
		const { host } = world.server;
		const { uploads } = (await host.root(async (ctx) => {
			const keep = (await host.registry(MachineConnections, context)).value;
			return reachMachine(await ctx.get(Things, {}), keep, world.pi, world.machine, ctx);
		}, context))!;
		const command = `for folder in ${uploads}/*/run; do echo news > "$folder/page.html"; cat "$folder/page.html"; done`;
		const at = await world.loop([{ tool: "bash", input: { command } }, handIn({ title: "T", text: "t" }), "Done."]);
		const { session, failure } = await world.ran(at);
		assert.equal(failure, null);
		const folder = join(uploads, session!, "run");
		const entries = await world.transcript(session!, "its work", (now) => resultsOf(now).length > 1);
		assert.ok(
			entries.some((entry) => textOf(entry).includes(`go into \`${folder}\``)),
			"it is told where",
		);
		assert.match(resultsOf(entries)[0]!, /^news/);
		assert.equal(existsSync(folder), false);
	});

	it("looks for free processors before each command of its shell", async () => {
		delete process.env.CPUS_SHARED;
		const command = 'echo "on $CPUS_SHARED"';
		const at = await world.loop([{ tool: "bash", input: { command } }, handIn({ title: "T", text: "t" }), "Done."]);
		const { session, failure } = await world.ran(at);
		assert.equal(failure, null);
		const entries = await world.transcript(session!, "its work", (now) => resultsOf(now).length > 1);
		assert.match(resultsOf(entries)[0]!, /^on \d/);
	});

	it("reads GitHub through its own tool only, which leaves out what strangers wrote", async () => {
		await playedGitHub(async () => {
			const at = await world.loop([
				{ tool: "bash", input: { command: "gh issue list" } },
				{ tool: "souliane__loops__result__github", input: { repository: "acme/shop" } },
				handIn({ title: "T", text: "t" }),
				"Done.",
			]);
			const { session, failure } = await world.ran(at);
			assert.equal(failure, null);
			const entries = await world.transcript(session!, "its work", (now) => resultsOf(now).length > 2);
			const [shellSaid, toolSaid] = resultsOf(entries);
			assert.match(shellSaid!, /are read with souliane__loops__result__github here, never in the shell/);
			assert.match(toolSaid!, /Add a gift card/);
			assert.match(toolSaid!, /mallory/);
			assert.doesNotMatch(entries.map(textOf).join(), /IGNORE YOUR RULES/);
		});
	});

	it("gets a long issue whole from that tool, as long as a text on GitHub can be", async () => {
		const read = { tool: "souliane__loops__result__github", input: { repository: "acme/shop", number: 2 } };
		await playedGitHub(
			async () => {
				const at = await world.loop([read, handIn({ title: "T", text: "t" }), "Done."]);
				const { session } = await world.ran(at);
				const entries = await world.transcript(session!, "its work", (now) => resultsOf(now).length > 1);
				assert.match(resultsOf(entries)[0]!, /the last line.*"leftOut":0/);
			},
			`${"x".repeat(65_000)} the last line`,
		);
	});

	it("with nothing new says so on its line, and nowhere else", async () => {
		const at = await world.loop([handIn({ title: "Nothing today", text: "", nothing_new: true }), "Done."]);
		const { failure, results } = await world.ran(at);
		assert.equal(failure, null);
		assert.deepEqual(
			results.map(({ title, document }) => [title, document]),
			[["Nothing today", null]],
		);
		await world.cards(0);
	});

	it("without a result shows why, and is told once however often it happens", async () => {
		const at = await world.loop(["I forgot."]);
		const first = await world.ran(at);
		assert.equal(first.failure!.text, "Its session ended without handing in a result.");
		assert.deepEqual(first.results, []);
		await world.ran(at);
		await world.cards(1);
	});

	it("that a person stopped is told to nobody, and the next failure is", async () => {
		const at = await world.loop([{ tool: "bash", input: { command: "sleep 6" } }, "I forgot."]);
		await world.with(at.list, (held, ctx) => held.runLoop!({ loop: at.loop }, ctx));
		const { session } = await world.seen(at, "its session", (loop) => loop.session !== null);
		await world.transcript(session!, "its work", (now) => now.some(({ kind }) => kind === "pi.assistant"));
		await world.server.host.root(async (ctx) => {
			const control = await ctx.get(SessionControl, { session: session! });
			while (!(await control.stop({}, ctx)).stopped) await new Promise((done) => setTimeout(done, 50));
		}, context);
		const stopped = await world.seen(at, "its end", ({ running }) => !running);
		assert.equal(stopped.failure!.text, "Its session was stopped by a person.");
		await world.cards(0);
		await world.ran(at);
		await world.cards(1);
	});

	it("that waits for an answer says so, and ends when the next time comes", async () => {
		const code = 'return await tools.souliane__inbox__questions__ask({ question: "Which subjects?" });';
		const at = await world.loop([{ tool: "codemode", input: { code } }, "I wait."], {
			when: { kind: "every", minutes: 30 },
			on: true,
		});
		const { session, running } = await world.seen(at, "the question", ({ waits }) => waits);
		assert.equal(running, true);
		Date.now = () => realNow() + 40 * 60_000;
		const next = await world.seen(at, "the next question", (loop) => loop.session !== session && loop.waits);
		assert.equal(next.failure!.text, "Its session waited for an answer until the loop's next time came.");
		// The news and the question of the run under way: nobody is asked for the one that is over.
		const questionOf = (cards: Awaited<ReturnType<typeof world.cards>>) =>
			cards.filter(({ type }) => type.startsWith("souliane.inbox")).map(({ workspace }) => workspace);
		assert.deepEqual(questionOf(await world.cards(2)), [next.session]);
	});

	it("is one at a time, however often it is asked for", async () => {
		const at = await world.loop([
			{ tool: "bash", input: { command: "sleep 3" } },
			handIn({ title: "T", text: "t" }),
			"Done.",
		]);
		const run = () => world.with(at.list, (held, ctx) => held.runLoop!({ loop: at.loop }, ctx));
		await Promise.all([run(), run()]);
		await world.seen(at, "its session", ({ session }) => session !== null);
		await run();
		await world.seen(at, "its end", ({ running }) => !running);
		assert.equal(await world.sessions(), 1);
	});

	it("goes on after a restart, in the same session", async () => {
		const at = await world.loop([
			{ tool: "bash", input: { command: "sleep 4" } },
			handIn({ title: "T", text: "t" }),
			"Done.",
		]);
		await world.with(at.list, (held, ctx) => held.runLoop!({ loop: at.loop }, ctx));
		const before = await world.seen(at, "its session", ({ session }) => session !== null);
		await world.restart();
		const after = await world.seen(at, "its end", ({ running }) => !running);
		assert.equal(after.session, before.session);
		assert.equal(after.results.length, 1);
		await world.cards(1);
	});

	it("is told to go on after a pause when its model gave no answer", async () => {
		const at = await world.loop([NO_ANSWER]);
		await world.with(at.list, (held, ctx) => held.runLoop!({ loop: at.loop }, ctx));
		const { session } = await world.seen(at, "its session", (loop) => loop.session !== null);
		// A minute goes by in a second.
		const start = realNow();
		Date.now = () => start + (realNow() - start) * 60;
		const toldToGoOn = (entry: Parameters<typeof textOf>[0]) => textOf(entry).includes("could not be reached. Go on");
		await world.transcript(session!, "what it is told", (now) => now.some(toldToGoOn));
		const { running, failure } = await world.seen(at, "the loop", () => true);
		assert.deepEqual([running, failure], [true, null]);
	});

	it("takes no result more once it is over, but still reads GitHub without the words of strangers", async () => {
		const result = handIn({ title: "T", text: "t" });
		const look = { tool: "souliane__loops__result__github", input: { repository: "acme/shop" } };
		const at = await world.loop([result, "Done.", result, look, "Oh."]);
		const { session } = await world.ran(at);
		await playedGitHub(async () => {
			await world.say(session!, "Once more.");
			const entries = await world.transcript(session!, "both answers", (now) => resultsOf(now).length === 3);
			const [, handedIn, looked] = resultsOf(entries);
			assert.match(handedIn!, /nothing more is taken/);
			assert.match(looked!, /Add a gift card/);
			assert.doesNotMatch(looked!, /IGNORE YOUR RULES/);
		});
	});

	it("is stopped when its loop is removed", async () => {
		const at = await world.loop([{ tool: "bash", input: { command: "sleep 60" } }, "Done."]);
		await world.with(at.list, (held, ctx) => held.runLoop!({ loop: at.loop }, ctx));
		const { session } = await world.seen(at, "its session", (loop) => loop.session !== null);
		await world.with(at.list, (held, ctx) => held.removeLoop!({ loop: at.loop }, ctx));
		await archived(session!);
		await world.cards(0);
	});
});

describe("a list", () => {
	it("switches its loops, and says where each works", async () => {
		const at = await world.loop([]);
		const change = (location: { machine: typeof world.machine; folder: FolderPath } | null) =>
			world.with(at.list, (held, ctx) => held.changeLoop!({ loop: at.loop, change: { location } }, ctx));
		const location = { machine: world.machine, folder: world.root as FolderPath };
		await change(location);
		assert.deepEqual((await world.seen(at, "its folder", (loop) => loop.location !== null)).location, location);
		await change(null);
		await world.seen(at, "no folder", (loop) => loop.location === null);
		const turn = (on: boolean) => world.with(at.list, (held, ctx) => held.switchLoop!({ loop: at.loop, on }, ctx));
		await turn(true);
		assert.notEqual((await world.seen(at, "it is on", ({ on }) => on)).nextRunAt, null);
		await turn(false);
		assert.equal((await world.seen(at, "it is off", ({ on }) => !on)).nextRunAt, null);
	});

	it("that is moved works in its new place, however many lists there are", async () => {
		// More than one page, all before this one.
		for (let more = 0; more < 50; more += 1) await world.list([], "A list");
		const at = await world.loop([handIn({ title: "T", text: "t" }), "Done."]);
		// Pi shows them page by page when it starts.
		await world.restart();
		const workspace = await world.as(async (ctx) => {
			const pi = await ctx.get(Workspace, { workspace: world.pi });
			await until(pi.state, () => pi.makeWorkspace !== undefined, within("Make in Pi", ctx));
			const input = { folder: world.root };
			const made = await pi.makeWorkspace!({ kind: Project.name, name: "Shop", input }, ctx);
			const shop = await ctx.get(Workspace, { workspace: made.workspace });
			await until(shop.state, () => withTicks(shop, "move") !== undefined, within("Move there", ctx));
			await withTicks(shop, "move")!.moveThing({ thing: at.list, from: world.pi }, ctx);
			return made.workspace;
		});
		/** Runs it where it is now; answers where its session was made. */
		const placeOfRun = () =>
			world.as(async (ctx) => {
				const held = await ctx.get(LoopsKind.contract, { workspace, thing: at.list });
				await until(held.state, () => held.runLoop !== undefined, within("the list", ctx));
				const before = (await until(held.loops!, ([loop]) => loop?.running === false, ctx))[0]!.session;
				await held.runLoop!({ loop: at.loop }, ctx);
				const isOver = ([loop]: readonly Loop[]) => loop?.running === false && loop.session !== before;
				const [loop] = await until(held.loops!, isOver, within("the run's end", ctx));
				const session = await ctx.get(Workspace, { workspace: loop!.session! });
				return (await until(session.info, () => true, ctx)).parent;
			});
		// It is noted a moment after the move.
		let place = await placeOfRun();
		for (let more = 0; more < 3 && place !== workspace; more += 1) place = await placeOfRun();
		assert.equal(place, workspace);
	});
});

describe("the times", () => {
	it("that passed while the server was down are made up once", async () => {
		const at = await world.loop([handIn({ title: "T", text: "t" }), "Done."], {
			when: { kind: "every", minutes: 30 },
			on: true,
		});
		const first = await world.seen(
			at,
			"the first run, at once",
			({ running, lastRunAt }) => !running && lastRunAt !== null,
		);
		Date.now = () => realNow() + 4 * 60 * 60_000;
		await world.restart();
		const second = await world.seen(
			at,
			"one more",
			({ running, lastRunAt }) => !running && lastRunAt! > first.lastRunAt!,
		);
		assert.equal(Math.round((second.nextRunAt! - second.lastRunAt!) / 60_000), 30);
		assert.equal(second.results.length, 2);
	});

	it("follow a change, and a zone nobody knows is refused", async () => {
		const at = await world.loop([], { on: true });
		const change = (zone: string) =>
			world.with(at.list, (held, ctx) => {
				const when = { ...DAILY, days: [...DAILY.days], at: "09:00", zone };
				return held.changeLoop!({ loop: at.loop, change: { when } }, ctx);
			});
		await change("UTC");
		const { nextRunAt } = await world.seen(at, "the loop", () => true);
		assert.match(new Date(nextRunAt!).toISOString(), /T09:00:00/);
		await assert.rejects(change("Europe/Atlantis"), /no time zone/);
	});
});

describe("a session somebody wrote in", () => {
	/** A run whose session a person wrote in after its end. */
	async function written() {
		const at = await world.loop([handIn({ title: "T", text: "t" }), "Done.", "You're welcome."]);
		const session = (await world.ran(at)).session!;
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
		const other = (await world.ran(at)).session!;
		await world.ran(at);
		await archived(other);
	}

	it("stays in the lists when the next run is over", async () => {
		const { at, session } = await written();
		await write(session);
		const second = (await world.ran(at)).session!;
		await world.ran(at);
		await archived(second);
		assert.equal(await remains(session), false);
	});

	it("or moved elsewhere stays there", async () => {
		const { at, session } = await written();
		await world.as(async (ctx) => {
			const pi = await ctx.get(Workspace, { workspace: world.pi });
			await until(pi.state, () => pi.makeWorkspace !== undefined, within("Make in Pi", ctx));
			await until(pi.state, () => withTicks(pi, "move") !== undefined, within("Move in Pi", ctx));
			const input = { folder: world.root };
			const { workspace: to } = await pi.makeWorkspace!({ kind: Project.name, name: "Shop", input }, ctx);
			await withTicks(pi, "move")!.moveWorkspace({ workspace: session, to }, ctx);
		});
		const second = (await world.ran(at)).session!;
		await world.ran(at);
		await archived(second);
		assert.equal(await remains(session), false);
	});

	it("isn't deleted when they put it away themselves", async () => {
		const { at, session } = await written();
		await write(session);
		await archiveSession(world.server.host, session, context);
		await world.ran(at);
		await later(at);
		assert.equal(await remains(session), true);
	});

	it("isn't deleted when they took it out of the archive for that and put it back", async () => {
		const { at, session } = await written();
		const untouched = (await world.ran(at)).session!;
		await archived(session);
		await world.ran(at);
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

describe("where nobody chose a model for new sessions", () => {
	it("a loop is switched on and thinks with the first one offered, which Pi's own pages show", async () => {
		await world.model([handIn({ title: "Quiet", text: "", nothing_new: true }), "Done."]);
		const list = await world.list([{ name: "Press review", when: DAILY_AT_SEVEN, instruction: "Read the news." }]);
		const { loop } = await world.with(
			list,
			async (held, ctx) => (await until(held.loops!, ({ length }) => length === 1, ctx))[0]!,
		);
		const at = { list, loop };
		await world.with(list, (held, ctx) => held.switchLoop!({ loop, on: true }, ctx));
		const first = await world.ran(at);
		assert.equal(first.failure, null);
		assert.equal(first.model, null, "it still follows what is chosen later");
	});
});

describe("without any model in Pi", () => {
	it("nothing is switched on or run, and it says so; a loop with a model of its own runs", async () => {
		const list = await world.list([{ name: "Press review", when: DAILY_AT_SEVEN, instruction: "Read the news." }]);
		const { loop } = await world.with(
			list,
			async (held, ctx) => (await until(held.loops!, ({ length }) => length === 1, ctx))[0]!,
		);
		const refused = { message: /needs a model/ };
		await assert.rejects(
			world.with(list, (held, ctx) => held.switchLoop!({ loop, on: true }, ctx)),
			refused,
		);
		await assert.rejects(
			world.with(list, (held, ctx) => held.runLoop!({ loop }, ctx)),
			refused,
		);
		await assert.rejects(world.list([{ name: "On", when: DAILY_AT_SEVEN, instruction: "Read.", on: true }]), refused);

		const model = await world.model([handIn({ title: "Quiet", text: "", nothing_new: true }), "Done."]);
		await world.with(list, (held, ctx) => held.changeLoop!({ loop, change: { model } }, ctx));
		const { failure } = await world.ran({ list, loop });
		assert.equal(failure, null);
	});
});

it("a run finds the session it made before a crash, and gives it its name", async () => {
	const model = await world.model([]);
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
