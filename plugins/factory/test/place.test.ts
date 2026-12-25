// The factory's own place and the fence around its sessions, on a real server with the scripted model: what reaches a
// session's prompt, and that it and the agents outside don't reach each other. Each time a session of the person's own
// shows that the test would notice.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
	type Ctx,
	type KindName,
	type PiRoamPrincipal,
	type Reference,
	type SessionId,
	sessionOf,
	type ThingId,
	ThingsList,
	type TypedPath,
	until,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { McpServerKind } from "@earendil-works/pi-roam/v1/mcp";
import { InstructionsKind, SkillsKind } from "@earendil-works/pi-roam/v1/prompt";
import { SessionDefaultsKind, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { within } from "@earendil-works/pi-roam/v1/testing";
import { type Loop, type LoopsId, LoopsKind } from "../../loops/contract.ts";
import { type FactoryId, FactoryKind } from "../contract.ts";
import { FactoryApp } from "../factories.ts";
import { FactoryPlace } from "../place.ts";
import { issue, nothing, resultsOf, SHOP, type Step, start, textOf, World } from "./kit.ts";

let world: World;
/** Where every session here works: a repository with rules of its own. */
let repository: string;
/** The home folder as a session's worker finds it. */
const realHome = process.env.HOME;
let home: string;
beforeEach(async () => {
	home = mkdtempSync(join(tmpdir(), "factory-home-"));
	process.env.HOME = home;
	world = await World.open();
	repository = join(world.clones, "shop");
	mkdirSync(repository);
	writeFileSync(join(repository, "AGENTS.md"), "REPOSITORY-RULE: run the tests.");
	for (const each of [home, world.server.home]) {
		const own = join(each, ".config", "pi");
		mkdirSync(join(own, "skills", "taxes"), { recursive: true });
		writeFileSync(join(own, "AGENTS.md"), "HOME-RULE: read my notes.");
		writeFileSync(join(own, "skills", "taxes", "SKILL.md"), "---\nname: taxes\ndescription: HOME-SKILL\n---\nMine.");
	}
	await make(world.pi, InstructionsKind.name, "Mine", { text: "PI-RULE: greet me." });
});
afterEach(async () => {
	assert.deepEqual(world?.server.errors, []);
	await world?.close();
	process.env.HOME = realHome;
	rmSync(home, { recursive: true, force: true });
});

type Own = Ctx<PiRoamPrincipal>;
type Factory = { readonly workspace: WorkspaceId; readonly factory: FactoryId };

const location = () => ({ machine: world.machine, folder: repository as TypedPath });

/** `workspace` as the person may make things in it. */
async function maker(workspace: WorkspaceId, ctx: Own) {
	const place = await ctx.get(Workspace, { workspace });
	await until(place.state, () => withTicks(place, "make") !== undefined, within("Make", ctx));
	return withTicks(place, "make")!;
}

function make(workspace: WorkspaceId, kind: KindName, name: string, input: unknown): Promise<ThingId> {
	return world.as(async (ctx) => (await (await maker(workspace, ctx)).makeThing({ kind, name, input }, ctx)).thing);
}

/** The things of `kind` at `workspace`. */
function things(workspace: WorkspaceId, kind: KindName) {
	return world.as(async (ctx) => {
		const { list } = await ctx.get(ThingsList, { workspace, kind, from: "" });
		return (await until(list, ({ rows }) => rows.length > 0, within(kind, ctx))).rows;
	});
}

/** A factory in a place of its own. */
async function inItsPlace(): Promise<Factory> {
	const workspace = await world.as(async (ctx) => {
		const input = { location: location(), repositories: [SHOP], preset: "off" };
		return (
			await (await maker(world.pi, ctx)).makeWorkspace({ kind: FactoryPlace.name, name: "Factory", input }, ctx)
		).workspace;
	});
	const [row] = await things(workspace, FactoryKind.name);
	return { workspace, factory: row!.thing as FactoryId };
}

/** A factory right in Pi. */
async function inPi(): Promise<Factory> {
	const factory = await make(world.pi, FactoryKind.name, "Factory", { location: location() });
	return { workspace: world.pi, factory: factory as FactoryId };
}

function at<T>(
	{ workspace, factory }: Factory,
	fn: (held: Reference<typeof FactoryKind.contract>, ctx: Own) => Promise<T>,
): Promise<T> {
	return world.as(async (ctx) => fn(await ctx.get(FactoryKind.contract, { workspace, thing: factory }), ctx));
}

/** A session of a loop made where the factory is, once it has answered. */
async function sessionOfThe({ workspace }: Pick<Factory, "workspace">, steps: readonly Step[]): Promise<SessionId> {
	const model = await world.model(steps);
	const when = { kind: "every", minutes: 60 } as const;
	const given = { name: "Look", when, instruction: "Look.", location: location(), model };
	const list = await loopsAt(workspace);
	return world.as(async (ctx) => {
		const held = await ctx.get(LoopsKind.contract, { workspace, thing: list });
		const { loop } = await held.addLoop!(given, ctx);
		await held.runLoop!({ loop }, ctx);
		const mine = (loops: readonly Loop[]) => loops.find((each) => each.loop === loop);
		const done = await until(
			held.loops!,
			(loops) => mine(loops)?.running === false && mine(loops)?.session !== null,
			within("the run's end", ctx),
		);
		return mine(done)!.session!;
	});
}

/** The list of loops in `workspace`: a factory's own place has one from the start. */
async function loopsAt(workspace: WorkspaceId): Promise<LoopsId> {
	const there = await world.as(async (ctx) => {
		const { list } = await ctx.get(ThingsList, { workspace, kind: LoopsKind.name, from: "here" });
		return (await until(list, () => true, ctx)).rows[0]?.thing;
	});
	return (there ?? (await make(workspace, LoopsKind.name, "Loops", {}))) as LoopsId;
}

/** A session of the person's own in Pi, told something. */
async function ownSession(steps: readonly Step[]): Promise<SessionId> {
	const model: ModelChoice = await world.model(steps);
	const session = await world.as(async (ctx) => {
		const input = { location: { kind: "folder", location: location() }, model };
		const made = await (await maker(world.pi, ctx)).makeWorkspace(
			{ kind: SessionWorkspace.name, name: "Mine", input },
			ctx,
		);
		return sessionOf(made.workspace);
	});
	await world.say(session, "Go.");
	return session;
}

/** Everything a session's model was given, once it has answered. */
async function told(session: SessionId): Promise<string> {
	const entries = await world.transcript(session, "an answer", (now) =>
		now.some(({ kind }) => kind === "pi.assistant"),
	);
	return JSON.stringify(entries);
}

const PRIVATE = ["HOME-RULE", "HOME-SKILL"];
const found = (text: string, words: readonly string[]) => words.filter((word) => text.includes(word));

describe("a place of the factory's own", () => {
	it("is made with its factory, fixed, and opens with the app", async () => {
		const { workspace, factory } = await inItsPlace();
		const [row] = await things(workspace, FactoryKind.name);
		assert.deepEqual([row!.fixed, row!.name], [true, "Factory"]);
		const info = await world.as(async (ctx) =>
			until((await ctx.get(Workspace, { workspace })).info, ({ opensWith }) => opensWith !== null, ctx),
		);
		assert.deepEqual(info.opensWith, { kind: "app", app: FactoryApp });
		const [checked] = await at({ workspace, factory }, (held, ctx) =>
			until(held.repositories!, ([first]) => first?.checking === false, within("the check", ctx)),
		);
		assert.deepEqual([checked!.repository, checked!.failure], [SHOP, null]);
	});

	it("needs a machine and a folder", async () => {
		const making = world.as(async (ctx) =>
			(await maker(world.pi, ctx)).makeWorkspace({ kind: FactoryPlace.name, name: "Factory", input: {} }, ctx),
		);
		await assert.rejects(making, /choose the machine/i);
	});
});

it("another machine or model can be chosen in the factory's own place", async () => {
	const factory = await inItsPlace();
	const model = await world.model(["Done."]);
	const settings = await at(factory, async (held, ctx) => {
		await held.changeSettings!({ location: location() }, ctx);
		return held.changeSettings!({ model }, ctx);
	});
	assert.deepEqual([settings.location?.machine, settings.model?.provider], [world.machine, model.provider]);
	const [device] = await things(factory.workspace, ThisDevice.name);
	assert.equal(device!.hidden, false);
});

it("a factory in its own place takes Pi's default model for the agents', also one that didn't come down to it", async () => {
	const model = await world.model(["Done."]);
	const [defaults] = await things(world.pi, SessionDefaultsKind.name);
	await world.as(async (ctx) => {
		const held = await ctx.get(SessionDefaultsKind.contract, {
			workspace: world.pi,
			thing: defaults!.thing as never,
		});
		await until(held.state, () => held.setFields !== undefined, within("the defaults", ctx));
		await held.setFields!({ model }, ctx);
	});
	const factory = await inItsPlace();
	const warnings = async () => {
		const [checked] = await at(factory, (held, ctx) =>
			until(held.repositories!, ([first]) => first?.checking === false, within("the check", ctx)),
		);
		return checked!.warnings;
	};
	assert.deepEqual(await warnings(), []);

	await world.as(async (ctx) => {
		const place = withTicks(await ctx.get(Workspace, { workspace: factory.workspace }), "hide");
		await place!.hideThing({ thing: defaults!.thing, shown: false }, ctx);
	});
	await at(factory, (held, ctx) => held.checkRepository!({ repository: SHOP }, ctx));
	assert.deepEqual(await warnings(), []);
});

describe("what reaches a session's prompt", () => {
	/** How many answers the person's session was asked for. */
	let asked = 1;

	it("is everything of the person's in a session of their own", async () => {
		const all = [...PRIVATE, "PI-RULE", "REPOSITORY-RULE"];
		const session = await ownSession(["Done."]);
		// Pi may still read the skills at the first message; they are there at a later one.
		await world.transcript(session, "all of it in the prompt", (entries) => {
			const isThere = found(JSON.stringify(entries), all).length === all.length;
			const answers = entries.filter(({ kind }) => kind === "pi.assistant").length;
			if (!isThere && answers === asked) {
				asked += 1;
				world.say(session, "Again.").catch(assert.ifError);
			}
			return isThere;
		});
	});

	it("is the repository's rules alone in the factory's own place", async () => {
		const text = await told(await sessionOfThe(await inItsPlace(), ["Done."]));
		assert.deepEqual(found(text, [...PRIVATE, "PI-RULE", "REPOSITORY-RULE"]), ["REPOSITORY-RULE"]);
	});

	it("is nothing that somebody adds above once the place is there", async () => {
		const factory = await inItsPlace();
		await make(world.pi, InstructionsKind.name, "Later", { text: "LATER-RULE: greet me twice." });
		const url = "https://mcp.example/later";
		await make(world.pi, McpServerKind.name, "later-notes", { transport: { kind: "http", url } });
		const text = await told(await sessionOfThe(factory, ["Done."]));
		assert.deepEqual(found(text, ["PI-RULE", "LATER-RULE", "later-notes", "REPOSITORY-RULE"]), ["REPOSITORY-RULE"]);
		const shown = await things(factory.workspace, InstructionsKind.name);
		assert.deepEqual(
			shown.map(({ hidden }) => hidden),
			[true, true],
		);
	});

	it("is nothing of the person's for a factory elsewhere", async () => {
		const text = await told(await sessionOfThe(await inPi(), ["Done."]));
		assert.deepEqual(found(text, [...PRIVATE, "PI-RULE", "REPOSITORY-RULE"]), ["REPOSITORY-RULE"]);
	});

	/** What a session that builds is told. */
	async function builder(factory: FactoryId): Promise<string> {
		const item = issue();
		const actions = [start(item, { folder: repository })];
		world.says({ answer: { ...nothing, items: [item], actions } }, { answer: { ...nothing, items: [item] } });
		await world.only(factory, "code");
		const [line] = await world.board(factory, "the session", ([row]) => (row?.building ?? null) !== null);
		return told(line!.building!);
	}

	for (const isPublic of [true, false])
		it(`is ${isPublic ? "not even" : "also"} what a person wrote for the place: public ${isPublic}`, async () => {
			world.engine.isPublic = isPublic;
			// Before the place: one that comes later is seen there only at the next look, half a minute on.
			const settings = { model: await world.model(["Done."]) };
			const factory = await inItsPlace();
			world.home = factory.workspace;
			await at(factory, (held, ctx) => held.changeSettings!(settings, ctx));
			await make(factory.workspace, InstructionsKind.name, "Here", { text: "PLACE-RULE: name my customers." });
			await world.knows(factory.factory, isPublic);
			const all = [...PRIVATE, "PI-RULE", "PLACE-RULE", "REPOSITORY-RULE"];
			const theirs = isPublic ? [] : ["PLACE-RULE"];
			assert.deepEqual(found(await builder(factory.factory), all), [...theirs, "REPOSITORY-RULE"]);
		});
});

describe("writing to other agents", () => {
	const send = (session: SessionId): Step => ({
		tool: "codemode",
		input: {
			code: `return await tools.pi__agent_to_agent__messages__send(${JSON.stringify({ session, message: "HELLO-THERE" })})`,
		},
	});
	/** What came of `sender`'s call, and whether `receiver` got the message. */
	async function sent(sender: SessionId, receiver: SessionId): Promise<{ said: string; arrived: boolean }> {
		const entries = await world.transcript(sender, "the call's end", (now) => resultsOf(now).length > 0);
		const got = JSON.stringify(await world.transcript(receiver, "its words", () => true));
		return { said: resultsOf(entries)[0]!, arrived: got.includes("HELLO-THERE") };
	}

	it("works between two sessions of the person's own", async () => {
		const receiver = await ownSession(["Done."]);
		await told(receiver);
		const { said } = await sent(await ownSession([send(receiver), "Sent."]), receiver);
		assert.match(said, /message/);
		await world.transcript(receiver, "the message", (now) => JSON.stringify(now).includes("HELLO-THERE"));
	});

	for (const [where, open] of [
		["in its own place", inItsPlace],
		["elsewhere", inPi],
	] as const) {
		it(`is refused to a session of a factory ${where}`, async () => {
			const receiver = await ownSession(["Done."]);
			await told(receiver);
			const { said, arrived } = await sent(await sessionOfThe(await open(), [send(receiver), "Sent."]), receiver);
			assert.match(said, /error/i);
			assert.equal(arrived, false);
		});

		it(`is refused to others who write to a session of a factory ${where}`, async () => {
			const receiver = await sessionOfThe(await open(), ["Done."]);
			const { said, arrived } = await sent(await ownSession([send(receiver), "Sent."]), receiver);
			assert.match(said, /error/i);
			assert.equal(arrived, false);
		});
	}
});

describe("the tools of a session", () => {
	const CODE = 'return await tools.pi__control__plugins__install({ source: "/nowhere" });';
	const installs: Step = { tool: "codemode", input: { code: CODE } };
	/** What came of the session's first call. */
	const said = async (session: SessionId) =>
		resultsOf(await world.transcript(session, "what came of it", (now) => resultsOf(now).length > 0))[0]!;

	it("put a plugin into Pi from a session of the person's own: the test would notice", async () => {
		assert.match(await said(await ownSession([installs, "Done."])), /nowhere/);
	});

	for (const [where, open] of [
		["in its own place", inItsPlace],
		["elsewhere", inPi],
	] as const)
		it(`put none into Pi from a loop of a factory ${where}`, async () => {
			assert.doesNotMatch(await said(await sessionOfThe(await open(), [installs, "Done."])), /nowhere/);
		});

	/** A session that builds, for a factory in Pi whose model takes `steps`. */
	async function building(steps: readonly Step[]): Promise<SessionId> {
		const factory = await world.factory(steps);
		const item = issue();
		world.says(
			{ answer: { ...nothing, items: [item], actions: [start(item, { folder: repository })] } },
			{ answer: { ...nothing, items: [item] } },
		);
		await world.only(factory, "code");
		const [line] = await world.board(factory, "the session", ([row]) => row !== undefined && row.building !== null);
		return line!.building!;
	}

	it("put none into Pi from a session that builds", async () => {
		assert.doesNotMatch(await said(await building([installs, "Done."])), /nowhere/);
	});

	it("take back a question of its own that became needless", async () => {
		world.engine.isPublic = true; // There a person is asked at once.
		const code =
			'const { request } = await tools.souliane__inbox__questions__ask({ question: "Which database?" }); ' +
			'return await tools.souliane__inbox__questions__withdraw({ request, why: "Found it in the settings." });';
		const text = await said(await building([{ tool: "codemode", input: { code } }, "Done."]));
		assert.match(text, /"status":\s*"closed"/);
		await world.cards(0);
	});

	it("are refused by name in a script, and no helper can be asked instead", async () => {
		const tries = (call: string) => `await (async () => ${call})().catch((error) => error.message)`;
		const make = tries('tools.pi__markdown_documents__document__make({ name: "Notes", markdown: "Mine." })');
		const spawn = tries('tools.pi__subagents__tools__spawn({ name: "helper", task: "Go." })');
		const code = `return [${make}, ${spawn}].join("\\n");`;
		const text = await said(await building([{ tool: "codemode", input: { code } }, "Done."]));
		assert.match(text, /document__make is closed to this session/);
		assert.match(text, /tools__spawn (is closed to this session|does not exist)/);
	});
});

/** Moves `thing` from Pi into a project of its own, and answers that. */
async function moved(thing: ThingId): Promise<WorkspaceId> {
	return world.as(async (ctx) => {
		const project = { kind: Project.name, name: "Shop", input: { folder: repository } };
		const { workspace } = await (await maker(world.pi, ctx)).makeWorkspace(project, ctx);
		const there = await ctx.get(Workspace, { workspace });
		await until(there.state, () => withTicks(there, "move") !== undefined, within("Move", ctx));
		await withTicks(there, "move")!.moveThing({ thing, from: world.pi }, ctx);
		return workspace;
	});
}

const parentOf = (session: SessionId) =>
	world.as(
		async (ctx) => (await until((await ctx.get(Workspace, { workspace: session })).info, () => true, ctx)).parent,
	);

describe("moved to another place", () => {
	it("a factory's sessions follow it", async () => {
		const factory = await world.factory(["Done."]);
		const workspace = await moved(factory);
		const item = issue();
		world.says(
			{ answer: { ...nothing, items: [item], actions: [start(item, { folder: repository })] } },
			{ answer: { ...nothing, items: [item] } },
		);
		const session = await at({ workspace, factory }, async (held, ctx) => {
			await held.switchLoop!({ loop: "code", on: true }, ctx);
			const { rows } = await until(
				held.board!,
				({ rows: [row] }) => row !== undefined && row.building !== null,
				within("the session", ctx),
			);
			return rows[0]!.building!;
		});
		assert.equal(await parentOf(session), workspace);
	});

	it("the sessions of loops follow their list, with the skills their person chose there", async () => {
		const workspace = await moved(await loopsAt(world.pi));
		await make(workspace, SkillsKind.name, "Skills", { user: true });
		const session = await sessionOfThe({ workspace }, ["Done."]);
		assert.deepEqual([await parentOf(session), ...found(await told(session), PRIVATE)], [workspace, "HOME-SKILL"]);
	});
});

describe("the review of a stranger's change", () => {
	const HEAD = "0a1b2c3d";
	const CALLS: readonly Step[] = [
		{ tool: "souliane__factory__stranger_review__look", input: {} },
		{ tool: "souliane__factory__stranger_review__look", input: { path: "../secret" } },
		{ tool: "bash", input: { command: "cat ../secret" } },
		{ tool: "read", input: { path: "../secret" } },
		{ tool: "codemode", input: { code: 'return await tools.bash({ command: "cat ../secret" });' } },
		{
			tool: "souliane__factory__stranger_review__report",
			input: {
				verdict: "changes",
				summary: "Read only.",
				findings: [{ text: "It reads a file it shouldn't.", blocking: true }],
				asked: [{ what: "A gift card", done: true, how: "gift.py" }],
			},
		},
		"Done.",
	];

	it("sees the change and nothing else, runs nothing, and hands in its verdict", async () => {
		const folder = join(world.clones, "review-12");
		mkdirSync(folder);
		writeFileSync(join(world.clones, "secret"), "THE-SECRET");
		writeFileSync(`${folder}.diff`, "+THE-CHANGE\n");
		const factory = await world.factory(CALLS);
		const pull = issue({ key: `${SHOP}#12`, kind: "pull", number: 12, state: "reviewing", head: HEAD });
		const facts = { number: 12, title: "Gift card", outsider: true, diff: `${folder}.diff` };
		const review = start(pull, { task: "review", title: "Review #12", branch: null, head: HEAD, folder, facts });
		world.says(
			{ answer: { ...nothing, items: [pull], actions: [review] } },
			{ answer: { ...nothing, items: [{ ...pull, state: "findings" }] } },
		);
		await world.only(factory, "review");
		const [run] = await world.told(1);
		assert.partialDeepStrictEqual(run, { ended: "finished", report: { verdict: "changes" } });

		const [line] = await world.board(factory, "the session", ([row]) => row !== undefined && row.review !== null);
		const entries = await world.transcript(line!.review!, "every call", (now) => resultsOf(now).length === 6);
		const [change, ...refused] = resultsOf(entries);
		assert.match(change!, /THE-CHANGE/);
		assert.deepEqual(
			refused.slice(0, 4).map((said) => /error|blocked|leads out|closed/i.test(said)),
			[true, true, true, true],
		);
		const all = JSON.stringify(entries);
		assert.doesNotMatch(all, /THE-SECRET/);
		// The instruction asks for nothing this session can't do.
		assert.doesNotMatch(
			textOf(entries.find(({ kind }) => kind.includes("input"))),
			/git rev-parse|Run the tests|worktree is/,
		);
	});
});
