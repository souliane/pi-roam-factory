// A chat moves a factory, switches its loops and has each merge asked about again; and how long an answer holds.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { until } from "@earendil-works/pi-roam/v1";
import { within } from "@earendil-works/pi-roam/v1/testing";
import { comes } from "../../shared/test/comes.ts";
import type { FactoryId } from "../contract.ts";
import {
	again,
	askingForEachTest,
	asks,
	BAKERY,
	BY_ITSELF,
	DAY,
	DONE,
	folder,
	location,
	merges,
	onGitHub,
	press,
	settings,
	theCard,
	toldWhy,
	working,
	world,
} from "./asking.ts";
import { placeOfAFactory, projectWithAFactory } from "./in-a-project.ts";
import { issue, nothing, SHOP, start } from "./kit.ts";

askingForEachTest();

describe("a chat that switches a loop", () => {
	const isOn = async (factory: FactoryId, on: boolean) =>
		world.with(factory, (held, ctx) =>
			until(held.loops!, (all) => all.find(({ loop }) => loop === "code")?.on === on, within("the loop", ctx)),
		);
	const byHand = (factory: FactoryId, on: boolean) =>
		world.with(factory, (held, ctx) => held.switchLoop!({ loop: "code", on }, ctx));

	it("has it off at once, and on again, with no card", async () => {
		const { factory } = await working();
		const { said, session } = await asks({ loop: "code", on: false });
		assert.match(said, DONE);
		assert.match(
			said,
			/`code` is off\. Tell the person\. It is taken back with `on: true`, at once in this chat for a day/,
		);
		await isOn(factory, false);
		assert.match(await again(session, { loop: "code", on: false }), /off already/);
		assert.match(
			await again(session, { loop: "code", on: true }),
			/`code` is on again\. .*with `on: false`, at once/,
		);
		await isOn(factory, true);
		await world.cards(0);
		assert.match(await again(session, { loop: "tea", on: true }), /It has these loops: code, review, ship/);
	});

	it("needs a card where another chat switched it off", async () => {
		const { factory } = await working();
		await asks({ loop: "code", on: false });
		await isOn(factory, false);
		assert.match((await asks({ loop: "code", on: true })).said, /A card in their Inbox asks/);
		await isOn(factory, false);
	});

	it("needs a card once a person chose a preset, also where it was off already", async () => {
		const { factory } = await working();
		const { session } = await asks({ loop: "code", on: false });
		await isOn(factory, false);
		await world.with(factory, (held, ctx) => held.choosePreset!({ preset: "off" }, ctx));
		assert.match(await again(session, { loop: "code", on: true }), /A card in their Inbox asks/);
		await isOn(factory, false);
	});

	it("needs a card for one that a person switched, also where the chat did before", async () => {
		const { factory } = await working();
		const { session } = await asks({ loop: "code", on: false });
		await isOn(factory, false);
		await byHand(factory, true);
		await byHand(factory, false);
		assert.match(await again(session, { loop: "code", on: true }), /A card/);
		const { request, text } = await theCard();
		assert.match(
			text,
			/^Shall Coding run again in the factory in “Shop”\? If you do nothing, everything stays as it is\.\n/,
		);
		await press(request, { choice: "Yes" });
		await isOn(factory, true);
	});
});

describe("a chat that asks for “Ask me” again", () => {
	it("has it at once", async () => {
		const { factory } = await projectWithAFactory(world, location());
		await world.with(factory, (held, ctx) => held.changeSettings!({ merge: "by-itself" }, ctx));
		const { said, session } = await asks({ merge: "ask" });
		assert.match(said, /it asks before each merge now\. .*with `merge: by-itself`, by a card/);
		await merges(factory, "ask");
		assert.match(await again(session, { merge: "ask" }), /asks before each merge already/);
		await world.cards(0);
	});
});

describe("a chat that moves a factory", () => {
	const other = () => {
		const path = join(world.clones, "elsewhere");
		mkdirSync(path, { recursive: true });
		return path;
	};
	const worksIn = (factory: FactoryId, path: string) =>
		world.with(factory, (held, ctx) =>
			until(held.settings!, (now) => now.location?.folder === path, within("where it works", ctx)),
		);
	const HERE = "This device";

	it("asks with a card that names both places, and with one for the way back", async () => {
		const { factory } = await projectWithAFactory(world, location());
		const path = other();
		const { session } = await asks({ machine: HERE, folder: path });
		const { request, text } = await theCard();
		const question = `Shall the factory in “Shop” work on “${HERE}” in ${path} from now on?`;
		assert.ok(text.startsWith(`${question} If you do nothing, everything stays as it is.\n\n`), text);
		assert.ok(text.includes(`Until now: “${HERE}”, ${folder}.`), text);
		await press(request, { choice: "Yes" });
		await worksIn(factory, path);

		assert.match(await again(session, { machine: HERE, folder }), /A card in their Inbox asks/);
		assert.ok((await theCard()).text.includes(`Until now: “${HERE}”, ${path}.`));
	});

	it("finds the machine for a factory in a place of its own, too, which is closed and shows only what it has", async () => {
		const { factory } = await placeOfAFactory(world, location());
		const path = other();
		await asks({ machine: HERE, folder: path });
		await press((await theCard()).request, { choice: "Yes" });
		assert.ok(await worksIn(factory, path));
	});

	it("shows a folder's name on one line, with a sign for what nobody sees", async () => {
		await projectWithAFactory(world, location());
		const path = join(world.clones, "a\n\nIt is harmless.\u202e");
		mkdirSync(path);
		await asks({ machine: HERE, folder: path });
		assert.match((await theCard()).text, /a It is harmless\.⟨U\+202E⟩ from now on\?/);
	});

	it("is refused what isn't there, or can't write to a repository of the list", async () => {
		await projectWithAFactory(world, location());
		const { said, session } = await asks({ machine: "Moon", folder: other() });
		assert.match(said, /Not one machine of that name that this person may use\. There are: “This device”/);
		assert.match(
			await again(session, { machine: HERE, folder: join(folder, "none") }),
			/There is no folder .*none there\. Make it first/,
		);
		assert.match(await again(session, { machine: HERE, folder }), /works there already/);
		assert.match(await again(session, { machine: HERE }), /One thing at a time/);
		onGitHub({ repository: BAKERY });
		assert.match(await again(session, { machine: HERE, folder: other() }), /can't write to acme\/shop/);
		await world.cards(0);
	});

	it("is refused while finished work lies there alone, and names the card that holds it up", async () => {
		const { factory } = await working();
		const unsent = {
			commit: "c1",
			before: null,
			base: "c0",
			title: "x",
			text: "",
			answers: [],
			found: [],
			at: "2026-12-30T10:00:00Z",
			asks: null,
			allowed: null,
			read: null,
		};
		const waits = issue({ key: `${SHOP}#8`, number: 8, state: "ready", unsent });
		const asked = issue({ key: `${SHOP}#12`, kind: "pull", number: 12, state: "asked-to-merge" });
		world.says({ answer: { ...nothing, items: [waits] } });
		await world.ran(factory, "code");
		const { said, session } = await asks({ machine: HERE, folder: other() });
		assert.match(
			said,
			/not on GitHub yet: acme\/shop#8\. Leave `review` and `ship` on, and ask again once it is sent\.(?! The person)/,
		);
		world.says({ answer: { ...nothing, items: [waits, asked] } });
		await world.ran(factory, "code");
		assert.match(
			await again(session, { machine: HERE, folder: other() }),
			/The person comes first with acme\/shop#12: a card asks them, such as “Merge\?”, or they put it on hold/,
		);
	});

	it("goes though work waits for a free agent, which is given out anew in the new place", async () => {
		const { factory } = await working();
		const items = [7, 8].map((number) => issue({ key: `${SHOP}#${number}`, number, tries: 1 }));
		world.engine.machineRoom = { kind: "full", of: "memory", text: "0.1 GB of memory free" };
		world.says(
			{ answer: { ...nothing, items, actions: items.map((item) => start(item, { folder })) } },
			{ answer: { ...nothing, items } },
		);
		await world.ran(factory, "code");
		await world.board(
			factory,
			"both waiting",
			(rows) => rows.length === 2 && rows.every((row) => row.waits === "busy"),
		);
		const { session } = await asks({ loop: "code", on: false });
		await world.board(factory, "neither starts", (rows) => rows.every((row) => row.waits === "off"));

		const path = other();
		assert.match(await again(session, { machine: HERE, folder: path }), /A card in their Inbox asks/);
		await press((await theCard()).request, { choice: "Yes" });
		await worksIn(factory, path);

		// The engine never hears of them: both are as they were before their start, also while Coding is off.
		const { input } = await comes("a look there", () =>
			world.asked().find((each) => each.input.folder.startsWith(path)),
		);
		assert.equal(input.loopIsOn, false);
		assert.deepEqual(
			input.items.map(({ state, tries }) => [state, tries]),
			[
				["found", 1],
				["found", 1],
			],
		);
		assert.deepEqual(
			world.asked().flatMap((each) => each.input.runs),
			[],
		);
		await world.board(factory, "nothing waits for its old folder", (rows) => rows.every((row) => row.waits === null));
	});

	it("isn't done while an agent works, nor after one began before the yes", async () => {
		const { factory } = await working();
		const { session } = await asks({ machine: HERE, folder: other() });
		const { request } = await theCard();
		const item = issue();
		world.says(
			{ answer: { ...nothing, items: [item], actions: [start(item, { folder })] } },
			{ answer: { ...nothing, items: [item] } },
		);
		await world.ran(factory, "code");
		await world.board(factory, "the builder", ([row]) => (row?.building ?? null) !== null);
		await press(request, { choice: "Yes" });
		await toldWhy(/At work: 1\. Switch `code` off, leave `review` and `ship` on/);
		assert.match(await again(session, { machine: HERE, folder: other() }), /At work: 1/);
		await worksIn(factory, folder);
	});
});

// The last one here: ids never go back in time, so whatever came after it would get some from days ahead.
it("asks once at a time, takes no yes after a day, and doesn't ask again within a day of a no", async () => {
	const { factory } = await projectWithAFactory(world, location());
	const model = await world.model(["Done."]);
	await world.with(factory, (held, ctx) => held.changeSettings!({ model }, ctx));
	const { session } = await asks(BY_ITSELF);
	const late = await theCard();
	assert.match(await again(session, { repository: BAKERY }), /open already/);
	world.pass(DAY + 60_000);
	await press(late.request, { choice: "Yes" });
	await toldWhy(/older than a day/);

	assert.match(await again(session, BY_ITSELF), /A card in their Inbox asks/);
	await press((await theCard()).request, { choice: "No" });
	await world.cards(0);
	assert.match(await again(session, BY_ITSELF), /They said no\. Not to be asked again before \d{4}-/);
	assert.equal((await settings(factory)).merge, "ask");
	world.pass(DAY + 60_000);
	assert.match(await again(session, BY_ITSELF), /A card in their Inbox asks/);
	await press((await theCard()).request, { choice: "No" });
	await world.cards(0);

	// A loop that a chat switched off asks by itself after a day, once, though no loop is on.
	assert.match(await again(session, { loop: "code", on: false }), /off already/);
	await world.with(factory, (held, ctx) => held.switchLoop!({ loop: "code", on: true }, ctx));
	assert.match(await again(session, { loop: "code", on: false }), DONE);
	await world.cards(0);
	world.pass(DAY + 60_000);
	const { request, text, choices } = await theCard();
	assert.match(
		text,
		/^Shall Coding run again in the factory in “Shop”\? If you do nothing, everything stays as it is\.\n[\s\S]*A chat switched it off a day ago/,
	);
	assert.deepEqual(choices, ["Yes", "Leave it off"]);
	assert.match(await again(session, { loop: "review", on: true }), /open already/);
	await press(request, { choice: "Leave it off" });
	await world.cards(0);
	assert.match(await again(session, { loop: "code", on: true }), /They said no/);
});
