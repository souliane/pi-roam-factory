// Skills on a real server, the engine played: which sets a factory has, what each session is given, and a required skill
// that can't be loaded, which holds up the work that needs it and nothing else.

import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT, until } from "@earendil-works/pi-roam/v1";
import { openNodeSqliteDatabase } from "@earendil-works/pi-roam/v1/server";
import { person, within } from "@earendil-works/pi-roam/v1/testing";
import type { FactoryId } from "../contract.ts";
import type { SetSkill } from "../engine/skill-set.ts";
import type { GivenSkill } from "../engine/skills-for.ts";
import { Trouble } from "../engine/trouble.ts";
import type { SkillSet } from "../skill-sync.ts";
import { StepHistory } from "../step-history.ts";
import type { SkillName } from "../steps.ts";
import { issue, nothing, SHOP, start, World } from "./kit.ts";

let world: World;
beforeEach(async () => {
	world = await World.open();
});
afterEach(async () => {
	assert.deepEqual(world?.server.errors, []);
	await world?.close();
});

const skill = (name: string, tree = "t1", over: Partial<SetSkill> = {}): SetSkill => ({
	name,
	description: `How ${name} is done here.`,
	requires: [],
	paths: [],
	path: `${name}/SKILL.md`,
	tree,
	problem: null,
	...over,
});

const [FIRST, SECOND] = ["a".repeat(40), "b".repeat(40)] as const;

const WHY = "tests/SKILL.md, line 2: it has no description";

const setsOf = (factory: FactoryId, what: string, done: (sets: readonly SkillSet[]) => boolean) =>
	world.with(factory, (held, ctx) => until(held.skillSets!, done, within(what, ctx)));

const add = (factory: FactoryId, repository: string) =>
	world.with(factory, (held, ctx) => held.addSkillSet!({ repository }, ctx));

describe("the sets of a factory", () => {
	it("stay at the commit somebody took, and say what a newer one changes before it is taken", async () => {
		const factory = await world.factory([], []);
		world.engine.skillSet = {
			commit: FIRST,
			skills: [
				skill("python"),
				skill("style", "t1", { paths: ["*.css"] }),
				skill("old"),
				skill("tests", "t1", { paths: ["b.py"] }),
			],
		};
		await add(factory, "acme/skills");
		const [set] = await setsOf(factory, "the set", ([one]) => one?.commit === FIRST && !one.looking);
		assert.deepEqual(
			set?.skills.map(({ name, paths }) => [name, paths]),
			[
				["python", []],
				["style", ["*.css"]],
				["old", []],
				["tests", ["b.py"]],
			],
		);
		world.engine.skillSet = {
			commit: SECOND,
			skills: [
				skill("python"),
				skill("style", "t2"),
				skill("new", "t3", { paths: ["a", "b"] }),
				skill("tests", "t2", { problem: WHY }),
				skill("other", "t1", { problem: WHY }),
			],
		};
		await world.with(factory, (held, ctx) => held.lookAtSkillSet!({ repository: "acme/skills" }, ctx));
		const [seen] = await setsOf(factory, "the newer one", ([one]) => one?.newer !== null);
		assert.equal(seen?.commit, FIRST);
		assert.deepEqual(seen.newer, {
			commit: SECOND,
			changed: ["style", "new", "tests", "other", "old"],
			paths: [
				{ name: "style", before: ["*.css"], after: [] },
				{ name: "new", before: [], after: ["a", "b"] },
			],
			lost: [
				{ name: "old", why: null },
				{ name: "tests", why: WHY },
			],
		});
		await assert.rejects(
			world.with(factory, (held, ctx) =>
				held.takeNewerSkills!({ repository: "acme/skills", commit: "c".repeat(40) }, ctx),
			),
			/look once more/,
		);
		await world.with(factory, (held, ctx) =>
			held.takeNewerSkills!({ repository: "acme/skills", commit: SECOND }, ctx),
		);
		const [taken] = await setsOf(factory, "the taken one", ([one]) => one?.commit === SECOND);
		assert.deepEqual(
			[taken?.newer, taken?.skills.map(({ name }) => name)],
			[null, ["python", "style", "new", "tests", "other"]],
		);
	});

	it("come at the commit that a file names, also over one that is there, and then see what is newer", async () => {
		const factory = await world.factory([], []);
		world.engine.skillSet = { commit: SECOND, skills: [skill("style")] };
		const at = (commit?: string) =>
			world.with(factory, (held, ctx) =>
				held.addSkillSet!({ repository: "acme/skills", ...(commit === undefined ? {} : { commit }) }, ctx),
			);
		await at(FIRST);
		const [set] = await setsOf(factory, "its skills", ([one]) => typeof one?.newer?.commit === "string");
		assert.deepEqual([set?.commit, set?.skills.length, set?.newer?.commit], [FIRST, 1, SECOND]);
		await at(SECOND);
		await setsOf(
			factory,
			"the other commit",
			([one]) => one?.commit === SECOND && !one.looking && one.newer === null,
		);
		await at(SECOND);
	});

	it("from before a skill could name files are looked at once by themselves, at the commit somebody took", async () => {
		const factory = await world.factory([], []);
		world.engine.skillSet = { commit: FIRST, skills: [skill("style", "t1", { paths: ["*.css"] })] };
		await add(factory, "acme/skills");
		await setsOf(factory, "the set", ([one]) => one?.commit === FIRST && !one.looking);
		world.engine.skillSet = { commit: SECOND, skills: [skill("style", "t2")] };
		const store = await openNodeSqliteDatabase(join(world.server.dataDir, "server", "store.sqlite"));
		const table = '"souliane.factory.skill-store:souliane.factory.skill-sets"';
		await store.exec(`UPDATE ${table} SET "skills" = replace("skills", '["*.css"]', 'null')`);
		await store.close();
		await world.restart();
		const [set] = await setsOf(factory, "the look", ([one]) => one?.newer?.commit === SECOND);
		assert.deepEqual([set?.commit, set?.skills.map(({ paths }) => paths)], [FIRST, [["*.css"]]]);
	});

	it("are changed only by who may change the settings", async () => {
		const factory = await world.factory([], []);
		for (const [role, may] of [
			["viewer", false],
			["participant", false],
			["editor", true],
		] as const) {
			const who = await person(world.server, { name: role, in: [world.pi], role }, BACKGROUND_CONTEXT);
			const there = await world.as(async (ctx) => {
				const held = await world.hold(factory, ctx);
				await until(held.skillSets!, () => true, within("the sets", ctx));
				const { addSkillSet, removeSkillSet, orderSkillSets, lookAtSkillSet, takeNewerSkills } = held;
				const methods = [addSkillSet, removeSkillSet, orderSkillSets, lookAtSkillSet, takeNewerSkills];
				return methods.map((method) => method !== undefined);
			}, who);
			assert.deepEqual(new Set(there), new Set([may]), role);
		}
	});

	it("stay as they are where a file names a commit that isn't the set's own, and it is said why", async () => {
		const factory = await world.factory([], []);
		world.engine.skillSet = { commit: FIRST, skills: [skill("style")] };
		await add(factory, "acme/skills");
		await setsOf(factory, "the set", ([one]) => one?.commit === FIRST && !one.looking);
		world.engine.notItsOwn = SECOND;
		const at = (repository: string) =>
			world.with(factory, (held, ctx) => held.addSkillSet!({ repository, commit: SECOND }, ctx));
		for (const repository of ["acme/skills", "acme/more"])
			await assert.rejects(at(repository), /The set wasn't taken: It isn't on the default branch\./);
		const sets = await setsOf(factory, "the sets", () => true);
		assert.deepEqual(
			sets.map(({ repository, commit }) => [repository, commit]),
			[["acme/skills", FIRST]],
		);
	});

	it("are each there once, in their order, say why one can't be fetched, and go", async () => {
		const factory = await world.factory([], []);
		await add(factory, "acme/skills");
		await assert.rejects(add(factory, "Acme/Skills"), /on the list already/);
		world.engine.skillSet = new Trouble("There is no repository acme/none on GitHub.");
		await add(factory, "acme/none");
		const sets = await setsOf(factory, "the failure", (all) => typeof all.at(-1)?.failure === "string");
		assert.deepEqual(
			sets.map(({ repository, commit }) => [repository, commit === null]),
			[
				["acme/skills", true],
				["acme/none", true],
			],
		);
		await world.with(factory, (held, ctx) => held.orderSkillSets!({ repositories: ["Acme/None"] }, ctx));
		await setsOf(factory, "the other order", ([first]) => first?.repository === "acme/none");
		await world.with(factory, (held, ctx) => held.removeSkillSet!({ repository: "acme/skills" }, ctx));
		assert.equal((await setsOf(factory, "one less", (all) => all.length === 1))[0]?.repository, "acme/none");
	});
});

/** A factory with a set that builds two issues, one at a time. */
async function building(): Promise<FactoryId> {
	const factory = await world.factory(["Done."]);
	world.engine.skillSet = { commit: FIRST, skills: [skill("style"), skill("django")] };
	await add(factory, "acme/skills");
	await setsOf(factory, "the set", ([one]) => one?.commit === FIRST);
	await world.with(factory, (held, ctx) => held.changeStep!({ step: "default", skills: ["style" as SkillName] }, ctx));
	await world.with(factory, (held, ctx) => held.changeSettings!({ agents: 1 }, ctx));
	for (const number of [7, 8]) mkdirSync(`${world.clones}/${number}`);
	const items = [7, 8].map((number) => issue({ key: `${SHOP}#${number}`, number }));
	const starts = items.map((item) => start(item, { folder: `${world.clones}/${item.number}` }));
	world.says({ answer: { ...nothing, items, actions: starts } }, { answer: { ...nothing, items } });
	await world.only(factory, "code");
	return factory;
}

const given = (name: string, why: GivenSkill["why"], text: string | null): GivenSkill => ({
	name,
	description: `How ${name} is done here.`,
	set: "acme/skills",
	commit: FIRST,
	why,
	location: `/srv/set/${name}/SKILL.md`,
	text,
});

describe("a session", () => {
	it("is given the skills of its step in its first message, and the others by name", async () => {
		world.engine.given = [
			given("style", "always", "---\nname: style\n---\n\nShort lines."),
			given("extra", "offered", null),
		];
		const factory = await building();
		const lines = await world.board(factory, "its session", (rows) => rows.some(({ building: at }) => at !== null));
		const session = lines.find(({ building: at }) => at !== null)?.building;
		assert.ok(session);
		const entries = await world.transcript(session, "its first message", (now) =>
			now.some((entry) => JSON.stringify(entry).includes("## The work")),
		);
		const told = entries.map((entry) => JSON.stringify(entry)).join();
		assert.match(told, /<skill name=\\"style\\" location=\\"\/srv\/set\/style\/SKILL\.md\\">/);
		assert.ok(told.includes("Short lines.") && !told.includes("name: style"));
		assert.match(told, /- extra \(`\/srv\/set\/extra\/SKILL\.md`\): How extra is done here\./);
		const work = { workspace: world.pi, thing: factory, repository: SHOP, key: `${SHOP}#7` };
		const had = await world.as(async (ctx) =>
			until((await ctx.get(StepHistory, work)).given, (all) => all.length > 0, within("its skills", ctx)),
		);
		const from = { set: "acme/skills", commit: FIRST };
		assert.deepEqual(
			had.map(({ task, skills }) => ({ task, skills })),
			[
				{
					task: "code",
					skills: [
						{ name: "style", why: "always", ...from },
						{ name: "extra", why: "offered", ...from },
					],
				},
			],
		);
		assert.deepEqual(world.engine.wished[0], {
			root: world.clones,
			folder: `${world.clones}/7`,
			sets: [{ repository: "acme/skills", commit: FIRST }],
			always: ["style"],
		});
		await world.with(factory, (held, ctx) => held.removeRepository!({ repository: SHOP }, ctx));
		await world.as(async (ctx) =>
			until((await ctx.get(StepHistory, work)).given, (all) => all.length === 0, within("no record of it", ctx)),
		);
	});

	it("doesn't start while a required skill can't be loaded, says why, and goes on once the skills changed", async () => {
		const why = "The required skill style can't be loaded: style/SKILL.md, line 2: a colon.";
		world.engine.given = new Trouble(why);
		const factory = await building();
		const lines = await world.board(
			factory,
			"both waiting",
			(rows) => rows.length === 2 && rows.every(({ waits }) => waits === "skills"),
		);
		assert.deepEqual(new Set(lines.map(({ busy }) => busy)), new Set([why]));
		assert.equal(await world.sessions(), 0);
		assert.deepEqual(
			world.asked().flatMap(({ input }) => input.runs),
			[],
		);
		const { pause } = await world.with(factory, async (held, ctx) => ({
			pause: await until(held.pause!, () => true, ctx),
		}));
		assert.equal(pause, null);
		world.engine.given = [];
		await world.with(factory, (held, ctx) => held.lookAtSkillSet!({ repository: "acme/skills" }, ctx));
		await world.board(factory, "a session", (rows) => rows.some(({ building: at }) => at !== null));
	});

	it("is tried again by itself after a while", async () => {
		world.engine.given = new Trouble("GitHub didn't answer in time.");
		const factory = await building();
		await world.board(factory, "waiting", (rows) => rows.some(({ waits }) => waits === "skills"));
		world.engine.given = [];
		const store = await openNodeSqliteDatabase(join(world.server.dataDir, "server", "store.sqlite"));
		await store.exec(`UPDATE "souliane.factory.store:souliane.factory.skill-waits" SET "until" = 1`);
		await store.close();
		await world.restart();
		const lines = await world.board(factory, "a session", (rows) => rows.some(({ building: at }) => at !== null));
		assert.ok(lines.every(({ waits }) => waits !== "skills"));
	});
});
