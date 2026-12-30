// The jobs of a loop over rows in memory, on a real server: what its line says when one can't do its work, and what goes
// after many runs.
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
	type Ctx,
	callerKeyOf,
	BACKGROUND_CONTEXT as context,
	type PiRoamPrincipal,
	type Reference,
	Request,
	until,
} from "@earendil-works/pi-roam/v1";
import { type DocumentId, DocumentKind } from "@earendil-works/pi-roam/v1/markdown-documents";
import { Things } from "@earendil-works/pi-roam/v1/server";
import { makeSession } from "../../shared/session.ts";
import { cardJob } from "../card-job.ts";
import { LoopNews } from "../contract.ts";
import { keepResult } from "../document.ts";
import { runJob } from "../run-job.ts";
import type { Parts } from "../store-parts.ts";
import type { LoopLine, RunLine } from "../tables.ts";
import { tidyJob } from "../tidy-job.ts";
import { World } from "./kit.ts";
import { loopLine, runLine } from "./rows.ts";

let world: World;
beforeEach(async () => {
	world = await World.open();
});
afterEach(async () => {
	assert.deepEqual(world?.server.errors, []);
	await world?.close();
});

type Job = {
	readonly run: (args: object, ctx: Ctx<PiRoamPrincipal>) => Promise<object>;
	readonly finish: (outcome: object, tx: object) => Promise<void>;
};

/** The store's rows in memory: one loop and its runs. */
class Rows {
	loop: LoopLine;
	runs: RunLine[];
	/** As the list was made; other numbers are from when it could be set. */
	keepDays = 3;

	constructor(loop: LoopLine, runs: RunLine[]) {
		this.loop = loop;
		this.runs = runs;
	}

	readonly tx = {
		get: async (table: string, { run }: { run?: string }) => {
			if (table === "lists") return { keepDays: this.keepDays };
			return table === "loops" ? this.loop : this.runs.find((each) => each.run === run);
		},
		update: (table: string, { run }: { run?: string }, change: object) => {
			if (table === "loops") this.loop = { ...this.loop, ...change };
			else Object.assign(this.runs.find((each) => each.run === run)!, change);
		},
		delete: (_table: string, { run }: { run: string }) => {
			this.runs = this.runs.filter((each) => each.run !== run);
		},
		start: () => undefined,
	};

	/** `made` over these rows, as the store would make it. */
	job(made: (parts: Parts) => unknown, over: { host?: () => unknown; tx?: () => Promise<never> } = {}): Job {
		const parts = {
			self: { job: (_definition: unknown, job: unknown) => job },
			rows: {
				lists: "lists",
				loops: "loops",
				runs: "runs",
				loopsOf: async () => [this.loop],
				runsLeft: async () => this.runs,
			},
			pulse: { beat: () => undefined },
			host: () => world.server.host,
			jobs: () => ({}),
			tx: (work: (tx: object) => unknown) => work(this.tx),
			...over,
		};
		return made(parts as unknown as Parts) as Job;
	}

	/** Runs `job` to its end, as Pi does. */
	async done(job: Job, args: object): Promise<void> {
		const result = await world.server.host.root((ctx) => job.run(args, ctx), context);
		await job.finish({ kind: "done", args, result }, this.tx);
	}
}

it("an older run that can't be cleaned up is said, stays as it was, and goes at the next try", async () => {
	const { person } = world.owner;
	const asked = { person, workspace: world.pi, title: "Press review", location: null, model: null, run: "o1" };
	const session = await world.server.host.root((ctx) => makeSession(world.server.host, asked, ctx), context);
	const now = { endedAt: Date.now() as RunLine["endedAt"], person, workspace: world.pi };
	const older = runLine({ ...now, run: "o1", session });
	const rows = new Rows(loopLine(), [older, runLine({ ...now, run: "o2", remains: "gone" })]);
	const { host } = world.server;
	const locked = {
		root: (...args: Parameters<typeof host.root>) =>
			older.remains === "archiving" ? Promise.reject(new Error("the door is locked")) : host.root(...args),
	};
	await rows.done(rows.job(tidyJob, { host: () => locked }), { list: rows.loop.list });
	assert.equal(rows.loop.leftover!.text, "An older run could not be cleaned up: the door is locked");
	assert.equal(older.remains, "there");
	assert.equal(await world.stateOf(session), "live");

	await rows.done(rows.job(tidyJob), { list: rows.loop.list });
	assert.equal(rows.loop.leftover, null);
	assert.equal(older.remains, "archived");
	assert.equal(await world.stateOf(session), "archived");
});

it("a run that breaks before its session is there is tried again, and then says what broke", async () => {
	const rows = new Rows(loopLine({ run: "o1" }), [runLine({ status: "working" })]);
	let tries = 0;
	const tx = () => {
		tries += 1;
		return Promise.reject(new Error("the disk is full"));
	};
	await rows.done(rows.job(runJob, { tx }), { run: "o1" });
	assert.equal(tries, 3);
	assert.equal(rows.loop.failure!.text, "It could not run: the disk is full");
	assert.equal(rows.loop.run, "");
});

it("a card that can't be raised is tried again, until its list is gone", async () => {
	const rows = new Rows(loopLine(), []);
	const isThere = [true, false];
	const job = rows.job(cardJob, { tx: async () => (isThere.shift() ? { keepDays: 3 } : undefined) as never });
	const { run, list, loop, person, workspace, session, machine } = runLine({
		workspace: "gone" as RunLine["workspace"],
	});
	const told = { title: "Tuesday", said: "", document: "" };
	const args = { run, list, loop, person, workspace, session, machine, name: "Press review", told, offer: null };
	const result = await world.server.host.root((ctx) => job.run(args, ctx), context);
	assert.deepEqual(result, { suggestion: "", words: "", by: "", isThere: false });
	assert.deepEqual(isThere, []);
});

it("a result handed in before the update says nothing of asking, so neither does its card", async () => {
	const { person } = world.owner;
	const rows = new Rows(loopLine(), [runLine({ run: "o1" })]);
	const { list, loop, machine } = runLine();
	const session = "" as RunLine["session"];
	const told = { title: "Tuesday", said: "", document: "" };
	const offer = { suggestions: [], link: "" };
	const args = { run: "o1", list, loop, person, workspace: world.pi, session, machine, name: "Press", told, offer };
	const job = rows.job(cardJob);
	const followed = world.server.host.root((ctx) => job.run(args, ctx), context);
	const [card] = await world.cards(1);
	assert.equal(Object.hasOwn(card!.input as object, "asks"), false);
	await world.as(async (ctx) => (await ctx.get(Request, { request: card!.request })).answer!({ answer: {} }, ctx));
	await followed;
});

it("a card and an answer from before the update still read", () => {
	const old = { name: "Press review", text: "Tuesday", document: null, session: null };
	assert.deepEqual(LoopNews.inputAt(old, 1), old);
	assert.deepEqual(LoopNews.answerAt({}, 1), {});
	const offering = { ...old, suggestions: ["Fix it"] };
	assert.deepEqual(LoopNews.inputAt(offering, 2), offering);
	const answered = { suggestion: "Fix it", words: "Now." };
	assert.deepEqual(LoopNews.answerAt(answered, 2), answered);
});

describe("after many runs", () => {
	const things = <T>(ask: (things: Reference<typeof Things>, ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
		world.server.host.root(async (ctx) => ask(await ctx.get(Things, {}), ctx), context);
	const result = { title: "Monday", text: "News.", nothingNew: false };

	/** Eleven runs, the oldest with a real document, which `change` may change before the clean-up. */
	async function cleanedUp(change: (document: DocumentId) => Promise<unknown>) {
		const { person } = world.owner;
		const oldest = runLine({ run: "o00", workspace: world.pi, person, remains: "gone", result });
		Object.assign(oldest, await world.server.host.root((ctx) => keepResult(oldest, ctx), context));
		const { document } = oldest;
		const later = Array.from({ length: 10 }, (_, index) =>
			runLine({ run: `o${index + 10}`, remains: "gone", result, document: `d${index}` as DocumentId }),
		);
		await change(document);
		const rows = new Rows(loopLine(), [oldest, ...later]);
		await rows.done(rows.job(tidyJob), { list: rows.loop.list });
		assert.equal(rows.loop.leftover, null);
		const asked = { workspace: world.pi, thing: document, callerKey: callerKeyOf({ kind: "server" }) };
		const isThere = await things(async (all, ctx) => (await all.answerOf(asked, ctx)) !== null);
		return { runs: rows.runs, isThere };
	}

	it("the text goes of each that no later one is given, and the document of the eleventh last", async () => {
		const { runs, isThere } = await cleanedUp(async () => undefined);
		assert.equal(isThere, false);
		assert.deepEqual(
			runs.map((run) => [run.document !== "", run.result !== null]),
			[[false, false], ...Array.from({ length: 9 }, () => [true, false]), [true, true]],
		);
	});

	it("a document somebody wrote in stays, and is theirs", async () => {
		const { runs, isThere } = await cleanedUp((thing) =>
			world.as(async (ctx) => {
				const held = await ctx.get(DocumentKind.contract, { workspace: world.pi, thing });
				await until(held.state, () => held.writeText !== undefined, ctx);
				await held.writeText!({ markdown: "News.\n\nMy note." }, ctx);
			}),
		);
		assert.equal(isThere, true);
		assert.equal(runs[0]!.document, "");
	});
});

it("a run of which nothing is left is forgotten, and one whose session is a person's is looked at no more", async () => {
	const runs = [runLine({ run: "o1", remains: "gone" }), runLine({ run: "o2", remains: "kept" })];
	const rows = new Rows(loopLine(), [...runs, runLine({ run: "o3", remains: "gone" })]);
	await rows.done(rows.job(tidyJob), { list: rows.loop.list });
	assert.deepEqual(
		rows.runs.map(({ run, left }) => [run, left]),
		[
			["o2", false],
			["o3", true],
		],
	);
});

it("a list whose number of days was changed once keeps that one", async () => {
	const { person } = world.owner;
	const asked = { person, workspace: world.pi, title: "Press review", location: null, model: null, run: "o1" };
	const session = await world.server.host.root((ctx) => makeSession(world.server.host, asked, ctx), context);
	const tenDaysAgo = (Date.now() - 10 * 86_400_000) as RunLine["endedAt"];
	const { machine } = world;
	const older = runLine({ run: "o1", session, person, workspace: world.pi, machine, endedAt: tenDaysAgo });
	const rows = new Rows(loopLine(), [older, runLine({ run: "o2", remains: "gone" })]);
	rows.keepDays = 30;
	await rows.done(rows.job(tidyJob), { list: rows.loop.list });
	assert.equal(await world.stateOf(session), "archived");
});
