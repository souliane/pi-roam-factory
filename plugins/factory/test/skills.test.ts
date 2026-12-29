// Sets of skills on a real server: which a factory has, and what a session of ours finds of them in Pi's own list.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, realpathSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT, type SessionId, until } from "@earendil-works/pi-roam/v1";
import { openNodeSqliteDatabase } from "@earendil-works/pi-roam/v1/server";
import { person, within } from "@earendil-works/pi-roam/v1/testing";
import type { FactoryId } from "../contract.ts";
import { fetchSkillSet, linkSkillSets, newestSkillSet } from "../engine/skill-set.ts";
import { Trouble } from "../engine/trouble.ts";
import type { SkillSet } from "../skill-sync.ts";
import { commit, PlayedSets } from "./engine/played-sets.ts";
import { issue, issues, nothing, SHOP, type Step, start, textOf, World } from "./kit.ts";

const [FIRST, SECOND] = ["a".repeat(40), "b".repeat(40)] as const;

let world: World;
beforeEach(async () => {
	world = await World.open();
});
afterEach(async () => {
	assert.deepEqual(world?.server.errors, []);
	// A set that was fetched can't be written to.
	spawnSync("chmod", ["-R", "u+w", world.clones]);
	await world?.close();
});

const setsOf = (factory: FactoryId, what: string, done: (sets: readonly SkillSet[]) => boolean) =>
	world.with(factory, (held, ctx) => until(held.skillSets!, done, within(what, ctx)));

const add = (factory: FactoryId, repository = "acme/skills") =>
	world.with(factory, (held, ctx) => held.addSkillSet!({ repository }, ctx));

const takeNewest = (factory: FactoryId, repository = "acme/skills") =>
	world.with(factory, (held, ctx) => held.takeNewestSkills!({ repository }, ctx));

describe("the sets of a factory", () => {
	it("stay at the commit that was newest, until somebody takes the newest", async () => {
		const factory = await world.factory([], []);
		await add(factory);
		world.engine.skillSet = SECOND;
		const [set] = await setsOf(factory, "the set", (all) => all.length === 1);
		assert.deepEqual(set, { repository: "acme/skills", commit: FIRST });
		await takeNewest(factory);
		await setsOf(factory, "the newer commit", ([one]) => one?.commit === SECOND);
	});

	it("are each there once, by name, and go", async () => {
		const factory = await world.factory([], []);
		await add(factory, "acme/skills");
		await add(factory, "Acme/More");
		await assert.rejects(add(factory, "acme/more"), /on the list already/);
		const sets = await setsOf(factory, "both", (all) => all.length === 2);
		assert.deepEqual(
			sets.map(({ repository }) => repository),
			["Acme/More", "acme/skills"],
		);
		await world.with(factory, (held, ctx) => held.removeSkillSet!({ repository: "acme/more" }, ctx));
		await setsOf(factory, "one less", (all) => all.length === 1);
		await assert.rejects(takeNewest(factory, "acme/more"), /acme\/more is not on the list/);
	});

	it("are not taken where they can't be had, and it is said why", async () => {
		const factory = await world.factory([], []);
		await add(factory);
		world.engine.skillSet = new Trouble("There is no repository acme/none on GitHub.");
		const why = /The set wasn't taken: There is no repository acme\/none on GitHub\./;
		await assert.rejects(add(factory, "acme/none"), why);
		await assert.rejects(takeNewest(factory), why);
		const sets = await setsOf(factory, "the sets", () => true);
		assert.deepEqual(sets, [{ repository: "acme/skills", commit: FIRST }]);
	});

	it("lie where they always lay, and one that was never fetched is fetched by taking the newest", async () => {
		const factory = await world.factory([], []);
		await add(factory);
		// As an earlier version left one whose first look failed. A table of another name would be found empty.
		const store = await openNodeSqliteDatabase(join(world.server.dataDir, "server", "store.sqlite"));
		await store.exec(`UPDATE "souliane.factory.skill-store:souliane.factory.skill-sets" SET "commit" = ''`);
		await store.close();
		await world.restart();
		await setsOf(factory, "the set", ([one]) => one?.commit === null);
		await takeNewest(factory);
		const [set] = await setsOf(factory, "its commit", ([one]) => one?.commit === FIRST);
		assert.equal(set?.repository, "acme/skills");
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
				const { addSkillSet, removeSkillSet, takeNewestSkills } = held;
				return [addSkillSet, removeSkillSet, takeNewestSkills].map((method) => method !== undefined);
			}, who);
			assert.deepEqual(new Set(there), new Set([may]), role);
		}
	});
});

/** Keeps a session at work until it is stopped. */
const BUSY: Step = { tool: "bash", input: { command: "sleep 600" } };

const skill = (description: string) => `---\ndescription: ${description}\n---\n\nDo it well.\n`;

/** The engine's sets are the shipped ones from here on, with GitHub's address leading to folders of the test. */
function shippedSets(): PlayedSets {
	const sets = new PlayedSets(realpathSync(world.root));
	world.engine.newestSkillSet = () => newestSkillSet(sets.run, "acme/skills");
	world.engine.fetchSkillSet = (_run, root, repository, commit) => fetchSkillSet(sets.run, root, repository, commit);
	world.engine.linkSkillSets = (_run, linking) => linkSkillSets(sets.run, linking);
	return sets;
}

/** What `session` was given, once it has answered and the words `once` are among it. */
async function given(session: SessionId, once: string): Promise<string> {
	const entries = await world.transcript(session, once, (now) => JSON.stringify(now).includes(once));
	return JSON.stringify(entries);
}

const sessionOf = async (factory: FactoryId, key: string, task: "building" | "review" = "building") => {
	const lines = await world.board(factory, `a session for ${key}`, (rows) =>
		rows.some((row) => row.key === key && row[task] !== null),
	);
	return lines.find((row) => row.key === key)![task]!;
};

/**
 * A factory whose agents stay at work, and two issues for it, each with a folder of its own. `begin` has the coding loop
 * start the agent of one.
 */
async function twoIssues() {
	const items = issues(7, 8);
	const folders = items.map(({ number }) => `${world.clones}/${number}`);
	for (const folder of folders) mkdirSync(folder);
	const factory = await world.factory([BUSY]);
	const begin = async (at: 0 | 1) => {
		// One agent is started half a minute after the one before.
		world.pass(60_000);
		const actions = [start(items[at]!, { folder: folders[at]! })];
		world.says({ answer: { ...nothing, items, actions } }, { answer: { ...nothing, items } });
		await (at === 0 ? world.only(factory, "code") : world.ran(factory, "code"));
		await sessionOf(factory, items[at]!.key);
	};
	return { factory, folders, begin };
}

describe("a session of ours", () => {
	it("finds a set's skills in Pi's own list, after the repository's own, whether it builds, repairs or reviews", async () => {
		const sets = shippedSets();
		commit(sets.origin("skills"), {
			"style/SKILL.md": skill("SET-STYLE"),
			"python/SKILL.md": skill("SET-PYTHON"),
			"django/SKILL.md": skill("SET-DJANGO"),
		});
		const clones = realpathSync(world.clones);
		const built = `${clones}/7`;
		// Its `.agents/skills` is a link to another folder of its own.
		mkdirSync(`${built}/.agents`, { recursive: true });
		symlinkSync("../.claude/skills", `${built}/.agents/skills`);
		commit(built, {
			".claude/skills/style/SKILL.md": skill("OWN-STYLE"),
			".pi/skills/python/SKILL.md": skill("OWN-PYTHON"),
		});
		const reviews = `${clones}/.factory-worktrees/acme/shop`;
		mkdirSync(`${reviews}/review-12`, { recursive: true });
		const open = (at: string) => ({
			tool: "read",
			input: { path: `${at}/.agents/skills/~factory-sets/acme~skills/django/SKILL.md` },
		});
		const factory = await world.factory([open(built), "Done."]);
		await add(factory);

		const item = issue();
		world.says({ answer: { ...nothing, items: [item], actions: [start(item, { folder: built })] } });
		await world.only(factory, "code");
		const builder = await given(await sessionOf(factory, item.key), "Do it well.");
		for (const listed of ["SET-DJANGO", "OWN-STYLE", "OWN-PYTHON"]) assert.ok(builder.includes(listed), listed);
		assert.doesNotMatch(builder, /SET-STYLE|SET-PYTHON/);
		assert.equal(spawnSync("git", ["-C", built, "status", "--porcelain"], { encoding: "utf8" }).stdout, "");

		const pull = issue({ key: `${SHOP}#12`, kind: "pull", number: 12, state: "fixing" });
		const repair = start(pull, { task: "ship", folder: built });
		world.says({ answer: { ...nothing, items: [pull], actions: [repair] } }, { answer: nothing });
		await world.only(factory, "ship");
		assert.match(await given(await sessionOf(factory, pull.key), "Do it well."), /SET-DJANGO/);

		const model = await world.model([open(reviews), "Read."]);
		await world.with(factory, (held, ctx) => held.changeSettings!({ model }, ctx));
		const read = issue({ key: `${SHOP}#13`, kind: "pull", number: 13, state: "reviewing" });
		const review = start(read, { task: "review", folder: `${reviews}/review-12` });
		world.says({ answer: { ...nothing, items: [read], actions: [review] } }, { answer: nothing });
		await world.only(factory, "review");
		const reviewer = await given(await sessionOf(factory, read.key, "review"), "Do it well.");
		for (const listed of ["SET-STYLE", "SET-PYTHON", "SET-DJANGO"]) assert.ok(reviewer.includes(listed), listed);
	});

	it("that builds keeps the commit it began with once a newer one is taken, and the next one has that", async () => {
		const sets = shippedSets();
		const first = commit(sets.origin("skills"), { "django/SKILL.md": skill("SET-DJANGO") });
		const { factory, folders, begin } = await twoIssues();
		await add(factory);
		await begin(0);

		const second = commit(sets.origin("skills"), { "django/SKILL.md": skill("NEWER-DJANGO") });
		await takeNewest(factory);
		await begin(1);

		const taken = folders.map((folder) =>
			realpathSync(join(folder, ".agents/skills/~factory-sets/acme~skills")).split("/").at(-1),
		);
		assert.deepEqual(taken, [first, second]);
	});

	it("starts without a set that can't be had, which the repository says until its loop looks again", async () => {
		const why = "Agents start without the skills of acme/skills here: GitHub said: Bad Gateway";
		world.engine.without = [why];
		const { factory, begin } = await twoIssues();
		const warned = async (is: boolean) =>
			world.with(factory, (held, ctx) =>
				until(
					held.repositories!,
					([row]) => row?.warnings.some(({ text }) => text === why) === is,
					within(is ? "the warning" : "no warning", ctx),
				),
			);
		await begin(0);
		await warned(true);
		await world.ran(factory, "code");
		await warned(false);

		await begin(1);
		await warned(true);
		assert.equal(world.engine.linked.length, 2);
	});

	it("starts, too, where the machine gives no answer about the sets, and says that", async () => {
		world.engine.without = new Trouble("sh did not answer within 60 seconds.");
		mkdirSync(`${world.clones}/7`);
		const item = issue();
		const factory = await world.factory([BUSY]);
		await add(factory);
		world.says({ answer: { ...nothing, items: [item], actions: [start(item, { folder: `${world.clones}/7` })] } });
		await world.only(factory, "code");
		await sessionOf(factory, item.key);
		const [row] = await world.with(factory, (held, ctx) =>
			until(held.repositories!, ([first]) => (first?.warnings.length ?? 0) > 0, within("the warning", ctx)),
		);
		assert.deepEqual(
			row!.warnings.map(({ text }) => text),
			["Agents start without your sets of skills here: sh did not answer within 60 seconds."],
		);
	});

	for (const isPublic of [false, true])
		it(`that shows a stranger's change gets no link of its own in a ${isPublic ? "public" : "private"} repository`, async () => {
			world.engine.isPublic = isPublic;
			const reviews = `${world.clones}/.factory-worktrees/acme/shop`;
			mkdirSync(`${reviews}/review-12`, { recursive: true });
			const item = issue({ kind: "pull", number: 12, state: "reviewing", isByOutsider: true });
			const factory = await world.factory(["Read."]);
			await world.knows(factory, isPublic);
			await add(factory);
			const review = start(item, { task: "review", folder: `${reviews}/review-12` });
			world.says({ answer: { ...nothing, items: [item], actions: [review] } }, { answer: nothing });
			await world.only(factory, "review");
			const session = await sessionOf(factory, item.key, "review");
			await world.transcript(session, "its first message", (now) =>
				now.some((entry) => textOf(entry).includes("## The work")),
			);
			// In a public one the folder of all reviews is put right all the same, so that it holds public sets alone.
			const sets = [{ repository: "acme/skills", commit: FIRST }];
			assert.deepEqual(
				world.engine.linked,
				isPublic ? [{ sets, isPublic, root: world.clones, folder: reviews }] : [],
			);
		});
});
