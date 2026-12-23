// The copy of its settings that a factory keeps beside its clones: written after a change, there when the factory is gone,
// and offered to the next one.

import assert from "node:assert/strict";
import { mkdirSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT, type TypedPath, until } from "@earendil-works/pi-roam/v1";
import { Things } from "@earendil-works/pi-roam/v1/server";
import { person, within } from "@earendil-works/pi-roam/v1/testing";
import { codeIn } from "../code-stored.ts";
import type { FactoryId } from "../contract.ts";
import type { FromBefore, SettingsCopy } from "../copy-sync.ts";
import { Trouble } from "../engine/trouble.ts";
import type { SkillName } from "../steps.ts";
import { World } from "./kit.ts";

let world: World;
beforeEach(async () => {
	world = await World.open();
});
afterEach(async () => {
	assert.deepEqual(world?.server.errors, []);
	await world?.close();
});

/** What was here before, once it is so. */
const beforeOf = (factory: FactoryId, what: string, done: (before: FromBefore | null) => boolean) =>
	world.with(factory, (held, ctx) => until(held.before!, done, within(what, ctx)));

const copyOf = (factory: FactoryId, what: string, done: (copy: SettingsCopy) => boolean) =>
	world.with(factory, (held, ctx) => until(held.copy!, done, within(what, ctx)));

function written(factory: FactoryId): string {
	assert.ok(world.engine.copies instanceof Map);
	return (
		world.engine.copies
			.get(factory)
			?.files.map(({ text }) => text)
			.join("\n") ?? ""
	);
}

/** The copy of `factory` once it says `word`. */
async function says(factory: FactoryId, word: string): Promise<void> {
	let last: number | null = null;
	while (!written(factory).includes(word))
		last = (await copyOf(factory, `a copy with ${word}`, ({ writtenAt }) => writtenAt !== last)).writtenAt;
}

describe("the copy a factory keeps of its settings", () => {
	it("outlives the factory, and the next one in this folder may take it over", async () => {
		const first = await world.factory([], ["acme/shop"]);
		await world.with(first, async (held, ctx) => {
			await held.changeSettings!({ agents: 4, privateWords: ["Initech"] }, ctx);
			await held.changeLoop!({ loop: "code", instruction: "My way." }, ctx);
			await held.addSkillSet!({ repository: "acme/skills", commit: "a".repeat(40) }, ctx);
			await held.changeStep!({ step: "review", skills: ["style" as SkillName] }, ctx);
		});
		await says(first, "My way.");
		await says(first, "acme/skills");
		await says(first, "style");
		assert.match(written(first), /acme\/shop/);
		assert.ok(!written(first).includes(world.clones), "it says where the factory works");
		await world.server.host.root(
			async (ctx) => (await ctx.get(Things, {})).remove({ thing: first }, ctx),
			BACKGROUND_CONTEXT,
		);

		const second = await world.factory([], []);
		const before = await beforeOf(second, "the settings from before", (now) => now !== null);
		const code = codeIn(before?.code ?? "");
		assert.deepEqual(
			[code?.settings.agents, code?.settings.privateWords, code?.loops.code?.text, code?.repositories],
			[4, ["Initech"], "My way.", ["acme/shop"]],
		);
		assert.deepEqual(
			[code?.skillSets, code?.steps?.review?.skills],
			[[{ repository: "acme/skills", commit: "a".repeat(40) }], ["style"]],
		);
		const { agents } = await world.with(second, (held, ctx) => until(held.settings!, () => true, ctx));
		assert.equal(agents, 2);
		await world.with(second, (held, ctx) => held.leaveBefore!(ctx));
		assert.equal(await beforeOf(second, "nothing from before", (now) => now === null), null);
		assert.match(written(first), /My way/);
	});

	it("is nobody's from before while its factory is there", async () => {
		const first = await world.factory([], []);
		await copyOf(first, "the first copy", ({ writtenAt }) => writtenAt !== null);
		const second = await world.factory([], []);
		await copyOf(second, "the second copy", ({ writtenAt }) => writtenAt !== null);
		assert.equal(await beforeOf(second, "what was before", () => true), null);
	});

	it("comes into another folder, too, also when writing there fails at first", async () => {
		const factory = await world.factory([], []);
		// The last thing a new factory here is given: after it nothing is left to be written.
		await says(factory, "faux-1");
		const folder = join(world.clones, "..", "elsewhere");
		mkdirSync(folder);
		world.engine.notWritten = new Trouble("The disk is full.");
		const location = { machine: world.machine, folder: folder as TypedPath };
		await world.with(factory, (held, ctx) => held.changeSettings!({ location }, ctx));
		await copyOf(factory, "the failure", ({ failure }) => failure !== null);
		world.engine.notWritten = undefined;
		await copyOf(factory, "the copy elsewhere", ({ failure }) => failure === null);
		assert.equal(world.engine.copiedTo, realpathSync(folder));
	});

	it("shows what was before to nobody who may only look", async () => {
		const first = await world.factory([], ["acme/secret"]);
		await says(first, "acme/secret");
		await world.server.host.root(
			async (ctx) => (await ctx.get(Things, {})).remove({ thing: first }, ctx),
			BACKGROUND_CONTEXT,
		);
		const second = await world.factory([], []);
		await beforeOf(second, "the settings from before", (now) => now !== null);
		const bob = await person(world.server, { name: "Bob", in: [world.pi], role: "viewer" }, BACKGROUND_CONTEXT);
		await world.as(async (ctx) => {
			const held = await world.hold(second, ctx);
			await until(held.copy!, () => true, within("the copy", ctx));
			assert.equal(held.before, undefined);
		}, bob);
	});

	it("says why it can't be written", async () => {
		world.engine.copies = new Trouble("The disk is full.");
		const factory = await world.factory([], []);
		const { failure } = await copyOf(factory, "the failure", (copy) => copy.failure !== null);
		assert.equal(failure, "The disk is full.");
	});
});
