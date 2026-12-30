// What a move of a factory waits for, or stops at, in the seconds between the "Yes" and the write.
import assert from "node:assert/strict";
import { mkdirSync, rmdirSync } from "node:fs";
import { join } from "node:path";
import { it } from "node:test";
import { until } from "@earendil-works/pi-roam/v1";
import { within } from "@earendil-works/pi-roam/v1/testing";
import { comes } from "../../shared/test/comes.ts";
import type { FactoryId } from "../contract.ts";
import {
	again,
	askingForEachTest,
	asks,
	bo,
	folder,
	location,
	press,
	theCard,
	toldWhy,
	working,
	world,
} from "./asking.ts";
import { placeOfAFactory } from "./in-a-project.ts";
import { issue, nothing, start } from "./kit.ts";

askingForEachTest();

const HERE = "This device";

function folderNamed(name: string): string {
	const path = join(world.clones, name);
	mkdirSync(path, { recursive: true });
	return path;
}

const worksIn = (factory: FactoryId, path: string) =>
	world.with(factory, (held, ctx) =>
		until(held.settings!, (now) => now.location?.folder === path, within("where it works", ctx)),
	);

/** Says "Yes" to the card of a move; the new machine's answer about GitHub comes once "list" is allowed. */
async function yesWhileGitHubIsAsked(): Promise<void> {
	const { request } = await theCard();
	const before = world.engine.listAsked;
	world.engine.listWaitsFor = "list";
	await press(request, { choice: "Yes" });
	await comes("GitHub asked", () => world.engine.listAsked > before);
}

it("isn't done where an agent began while GitHub was asked", async () => {
	const { factory } = await working();
	await asks({ machine: HERE, folder: folderNamed("elsewhere") });
	await yesWhileGitHubIsAsked();
	const item = issue();
	world.says(
		{ answer: { ...nothing, items: [item], actions: [start(item, { folder })] } },
		{ answer: { ...nothing, items: [item] } },
	);
	await world.ran(factory, "code");
	await world.board(factory, "the builder", ([row]) => (row?.building ?? null) !== null);
	world.engine.allow("list");
	await toldWhy(/At work: 1/);
	assert.ok(await worksIn(factory, folder));
});

it("isn't done where a person moved it while GitHub was asked", async () => {
	const { factory } = await working();
	await asks({ machine: HERE, folder: folderNamed("elsewhere") });
	await yesWhileGitHubIsAsked();
	const theirs = { ...location(), folder: folderNamed("theirs") as never };
	await world.with(factory, (held, ctx) => held.changeSettings!({ location: theirs }, ctx));
	world.engine.allow("list");
	await toldWhy(/What the card showed has changed since/);
	assert.ok(await worksIn(factory, theirs.folder));
});

it("isn't done where the folder is gone by the yes", async () => {
	const { factory } = await working();
	const path = folderNamed("elsewhere");
	await asks({ machine: HERE, folder: path });
	const { request } = await theCard();
	rmdirSync(path);
	await press(request, { choice: "Yes" });
	await toldWhy(/There is no folder .*elsewhere there/);
	assert.ok(await worksIn(factory, folder));
});

it("has nothing to tell where it works there already at the yes, as after a stop of Pi right behind the move", async () => {
	const { factory } = await working();
	const path = folderNamed("elsewhere");
	await asks({ machine: HERE, folder: path });
	const { request } = await theCard();
	const there = { ...location(), folder: path as never };
	await world.with(factory, (held, ctx) => held.changeSettings!({ location: there }, ctx));
	await press(request, { choice: "Yes" });
	await world.cards(0);
	assert.ok(await worksIn(factory, path));
});

it("waits for a look under way, whose answer is for the old folder", async () => {
	const { factory } = await working();
	const path = folderNamed("elsewhere");
	await asks({ machine: HERE, folder: path });
	const { request } = await theCard();
	const item = issue({ tries: 1 });
	world.engine.machineRoom = { kind: "full", of: "memory", text: "0.1 GB of memory free" };
	world.says(
		{ waitFor: "look", answer: { ...nothing, items: [item], actions: [start(item, { folder })] } },
		{ answer: { ...nothing, items: [item] } },
	);
	await world.with(factory, (held, ctx) => held.runNow!({ loop: "code" }, ctx));
	await world.run(factory, "code", "the look", ({ running }) => running);
	const before = world.engine.listAsked;
	await press(request, { choice: "Yes" });
	await comes("GitHub asked", () => world.engine.listAsked > before);
	await new Promise((done) => setTimeout(done, 1000));
	assert.ok(await worksIn(factory, folder));

	world.engine.allow("look");
	assert.ok(await worksIn(factory, path));
	await world.cards(0);
	// What that look began never starts in the old folder: it is as it was before its start.
	await world.with(factory, (held, ctx) => held.runNow!({ loop: "code" }, ctx));
	const { input } = await comes("a look there", () =>
		world.asked().find((each) => each.input.folder.startsWith(path)),
	);
	assert.deepEqual([input.items.map(({ state }) => state), input.runs], [["found"], []]);
});

it("isn't asked for while what an agent finished lies there and the engine hasn't heard of it", async () => {
	const { factory } = await working();
	const item = issue();
	const model = await world.model(["Done."]);
	await world.with(factory, (held, ctx) => held.changeSettings!({ model }, ctx));
	world.says(
		{ answer: { ...nothing, items: [item], actions: [start(item, { folder })] } },
		{ trouble: { text: "git: the disk is full", retry: true } },
	);
	await world.ran(factory, "code");
	await world.run(factory, "code", "the failed look", ({ failure }) => failure !== null);
	const wanted = { machine: HERE, folder: folderNamed("elsewhere") };
	const { session } = await asks({});
	const FINISHED = /Just finished there, and not taken over yet: acme\/shop#7\. Ask again in a minute/;
	await comes("its end", async () => FINISHED.test(await again(session, wanted)));

	world.says({ answer: { ...nothing, items: [item] } });
	await world.ran(factory, "code");
	assert.match(await again(session, wanted), /A card in their Inbox asks/);
});

it("says nothing of machines that the person may not use, nor of their folders", async () => {
	const made = await placeOfAFactory(world, location());
	const who = await bo(made, "editor", "editor");
	const { session } = await asks({});
	for (const path of [folderNamed("elsewhere"), join(folder, "none")])
		assert.match(
			await again(session, { machine: HERE, folder: path }, who.person),
			/Not one machine of that name that this person may use\. There are: \.$/,
		);
});

// The last one here: ids never go back in time.
it("isn't done where a look goes on and on", async () => {
	const { factory } = await working();
	await asks({ machine: HERE, folder: folderNamed("elsewhere") });
	const { request } = await theCard();
	world.says({ waitFor: "look", answer: nothing });
	await world.with(factory, (held, ctx) => held.runNow!({ loop: "code" }, ctx));
	await world.run(factory, "code", "the look", ({ running }) => running);
	const before = world.engine.listAsked;
	await press(request, { choice: "Yes" });
	await comes("GitHub asked", () => world.engine.listAsked > before);
	await new Promise((done) => setTimeout(done, 1000));
	world.pass(150_000);
	await toldWhy(/Its loops look at GitHub without a pause/);
	assert.ok(await worksIn(factory, folder));
});
