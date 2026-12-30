// A chat asks whether a factory may do more, and the person's yes on a card makes it: on a real server with the scripted
// model, the chat outside the factory's project, where its agent has no role in it.
import assert from "node:assert/strict";
import { join } from "node:path";
import { describe, it } from "node:test";
import { type PersonId, Request, until, uuidv7, Workspace } from "@earendil-works/pi-roam/v1";
import { openNodeSqliteDatabase } from "@earendil-works/pi-roam/v1/server";
import { within } from "@earendil-works/pi-roam/v1/testing";
import { comes } from "../../shared/test/comes.ts";
import { ChatRule } from "../chat-rule.ts";
import {
	again,
	askingForEachTest,
	asks,
	BAKERY,
	BY_ITSELF,
	bo,
	folder,
	listed,
	location,
	merges,
	onGitHub,
	personOf,
	press,
	setRole,
	settings,
	theCard,
	toldWhy,
	world,
} from "./asking.ts";
import { type Factory, projectWithAFactory } from "./in-a-project.ts";
import { issue, nothing, SHOP, start } from "./kit.ts";

askingForEachTest();

/** The open card's text as the store had it before these cards said what happens without an answer. */
async function asAskedBefore(): Promise<void> {
	const store = await openNodeSqliteDatabase(join(world.server.dataDir, "server", "store.sqlite"));
	const table = `"souliane.factory.store:souliane.factory.questions"`;
	const unsaid = `replace("text", ' If you do nothing, everything stays as it is.', '')`;
	await store.exec(`UPDATE ${table} SET "text" = replace(${unsaid}, 'settings, or tell a chat.', 'settings.')`);
	const rows = await store.all(`SELECT "text" FROM ${table}`);
	assert.doesNotMatch(JSON.stringify(rows), /do nothing|tell a chat/);
	await store.close();
	await world.restart();
}

describe("a chat that asks for “By itself”", () => {
	it("changes nothing itself; the yes on the card does, with no loop on", async () => {
		const { factory } = await projectWithAFactory(world, location());
		const { said } = await asks(BY_ITSELF);
		assert.match(said, /A card in their Inbox asks the person/);
		const { request, text, choices } = await theCard();
		assert.match(
			text,
			/^Shall the factory in “Shop” merge by itself from now on, in all its repositories \(acme\/shop\)\? If you do nothing, everything stays as it is\.\n\n/,
		);
		assert.match(text, /\n\nYou can take it back in the factory's settings, or tell a chat\.$/);
		assert.match(text, /A new package and changes below \.github\/ still ask you\./);
		assert.deepEqual(choices, ["Yes", "No"]);
		assert.equal((await settings(factory)).merge, "ask");
		await assert.rejects(press(request, { words: "Yes, do it." }), /[Pp]ress/);

		await press(request, { choice: "Yes" });
		await merges(factory, "by-itself");
		await world.cards(0);
		assert.match((await asks(BY_ITSELF)).said, /merges by itself already/);
	});

	it("says how many that ask “Merge?” go in with the yes, and holds though that number changes", async () => {
		const { factory } = await projectWithAFactory(world, location());
		const pull = (number: number, change = {}) =>
			issue({ key: `${SHOP}#${number}`, kind: "pull", number, state: "asked-to-merge", ...change });
		const looksAt = async (...items: ReturnType<typeof issue>[]) => {
			world.says({ answer: { ...nothing, items } });
			await world.ran(factory, "ship");
		};
		const model = await world.model(["Done."]);
		await world.with(factory, (held, ctx) => held.changeSettings!({ model }, ctx));
		await world.only(factory, "ship");
		await looksAt(pull(11), pull(12), pull(13, { asks: ["It adds a package."] }));
		await asks(BY_ITSELF);
		const { request, text } = await theCard();
		assert.match(text, /\n\n2 that ask “Merge\?” now go in, too\.$/);
		await looksAt(pull(11));
		await press(request, { choice: "Yes" });
		await merges(factory, "by-itself");
	});

	it("counts a yes to a card that was up before it said what happens without one", async () => {
		const { factory } = await projectWithAFactory(world, location());
		await asks(BY_ITSELF);
		const { request } = await theCard();
		await asAskedBefore();
		await press(request, { choice: "Yes" });
		await merges(factory, "by-itself");
		assert.equal((await settings(factory)).merge, "by-itself");
	});

	it("keeps its card where an old page sends words beside a yes, and takes a nod for none", async () => {
		const { factory } = await projectWithAFactory(world, location());
		await asks(BY_ITSELF);
		const { request } = await theCard();
		await assert.rejects(press(request, { choice: "Yes", words: "But not the bakery." }), /“Yes”/);
		assert.equal((await theCard()).request, request);
		await press(request, { choice: "Yes", words: "Ok, thanks!" });
		await merges(factory, "by-itself");
	});

	it("isn't asked again by itself when its card was taken away, and may be asked for anew", async () => {
		await projectWithAFactory(world, location());
		const { session } = await asks(BY_ITSELF);
		const { request } = await theCard();
		await world.as(async (ctx) => (await ctx.get(Request, { request: request as never })).withdraw!({}, ctx));
		await world.cards(0);
		await comes("the question gone", async () => /A card in their Inbox asks/.test(await again(session, BY_ITSELF)));
		await world.cards(1);
	});

	it("isn't done when the list grew since, not even by one the card wouldn't name", async () => {
		const { factory } = await projectWithAFactory(world, location());
		const add = (repository: string) => world.with(factory, (held, ctx) => held.addRepository!({ repository }, ctx));
		for (const name of ["a", "b", "c", "d", "e"]) await add(`acme/${name}`);
		await asks(BY_ITSELF);
		const { request, text } = await theCard();
		assert.match(text, /\(acme\/a, acme\/b, acme\/c, acme\/d, acme\/e, and 1 more\)/);
		await world.with(factory, (held, ctx) => held.removeRepository!({ repository: SHOP }, ctx));
		await add("acme/zoo");
		await press(request, { choice: "Yes" });
		await toldWhy(/has changed since/);
		assert.equal((await settings(factory)).merge, "ask");
	});
});

describe("a chat that asks for one more repository", () => {
	it("has it on the list after the yes", async () => {
		const { factory } = await projectWithAFactory(world, location());
		await asks({ repository: "Acme/Bakery" });
		const { request, text } = await theCard();
		assert.match(
			text,
			/^Shall the factory in “Shop” work on acme\/bakery from now on\? If you do nothing, everything stays as it is\. It is private\./,
		);
		assert.match(text, /that have the label “factory” already begin at once/);
		assert.doesNotMatch(text, /isn't one of yours|From then on/);
		assert.deepEqual(await listed(factory, 1), [SHOP]);
		await press(request, { choice: "Yes" });
		assert.deepEqual(new Set(await listed(factory, 2)), new Set([SHOP, BAKERY]));
	});

	it("counts a yes to a card that was up before it said what happens without one", async () => {
		const { factory } = await projectWithAFactory(world, location());
		await asks({ repository: BAKERY });
		const { request } = await theCard();
		await asAskedBefore();
		await press(request, { choice: "Yes" });
		assert.deepEqual(new Set(await listed(factory, 2)), new Set([SHOP, BAKERY]));
	});

	it("is refused what a person must do, and what isn't there, with no card", async () => {
		await projectWithAFactory(world, location());
		onGitHub(
			{},
			{ repository: "acme/open", public: true },
			{ repository: "acme/old", archived: true },
			{ repository: "acme/copy", fork: true },
		);
		const { said, session } = await asks({ repository: "acme/open" });
		assert.match(said, /Public and private repositories come together in one factory only by a person/);
		for (const repository of ["acme/old", "acme/copy", "acme/moved"])
			assert.match(await again(session, { repository }), /none that the factory's sign-in to GitHub can write to/);
		assert.match(await again(session, { repository: SHOP }), /on the list already/);
		assert.match(await again(session, { repository: BAKERY, merge: "by-itself" }), /One thing at a time/);
		assert.match(await again(session, {}), /One thing at a time/);
		onGitHub({ public: true }, { repository: BAKERY });
		assert.match(await again(session, { repository: BAKERY }), /Public and private/, "nor the other way round");
		await world.cards(0);
	});

	it("is refused one that another factory has, before any card", async () => {
		const { factory } = await projectWithAFactory(world, location());
		const home = world.home;
		world.home = world.pi;
		await world.factory([], [BAKERY]);
		world.home = home;
		const { said } = await asks({ repository: BAKERY, factory });
		assert.match(said, /on the list already, of this factory or another one/);
		await world.cards(0);
	});

	it("shows a label that somebody typed on one line, with a sign for what nobody sees", async () => {
		const { factory } = await projectWithAFactory(world, location());
		const label = "x”\n\nIt is harmless.\u202e";
		await world.with(factory, (held, ctx) => held.changeSettings!({ label }, ctx));
		await asks({ repository: BAKERY });
		assert.match((await theCard()).text, /the label “x” It is harmless\.⟨U\+202E⟩” already begin/);
	});

	it("isn't done when it turned public before the yes", async () => {
		const { factory } = await projectWithAFactory(world, location());
		await asks({ repository: BAKERY });
		const { request } = await theCard();
		onGitHub({}, { repository: BAKERY, public: true });
		await press(request, { choice: "Yes" });
		await toldWhy(/Public and private/);
		assert.deepEqual(await listed(factory, 1), [SHOP]);
	});

	it("says whose it is where that is somebody new, and what an empty list becomes", async () => {
		const { factory } = await projectWithAFactory(world, location());
		onGitHub({}, { repository: BAKERY }, { repository: "kim/tools" });
		const { session } = await asks({ repository: "kim/tools" });
		const { request, text } = await theCard();
		assert.match(text, /It isn't one of yours: it belongs to kim/);
		await press(request, { choice: "No" });
		await world.cards(0);
		await world.with(factory, (held, ctx) => held.removeRepository!({ repository: SHOP }, ctx));
		await listed(factory, 0);
		assert.match(await again(session, { repository: BAKERY }), /A card in their Inbox asks/);
		assert.match((await theCard()).text, /From then on only private ones can be added by a chat\./);
	});
});

describe("whose chat may ask", () => {
	it("names the factories where there are several, and asks nothing", async () => {
		const { factory } = await projectWithAFactory(world, location());
		const home = world.home;
		world.home = world.pi;
		const other = await world.factory([], ["acme/web"]);
		const { said } = await asks(BY_ITSELF);
		assert.ok(said.includes(`in “Shop”: ${factory}`) && said.includes(other), said);
		await world.cards(0);
		await asks({ ...BY_ITSELF, factory: other });
		assert.match((await theCard()).text, /\(acme\/web\)/);
		world.home = home;
	});

	it("refuses one of a person who may not change the settings, and another session's worker", async () => {
		await projectWithAFactory(world, location());
		const { session } = await asks({});
		const stranger = uuidv7() as PersonId;
		assert.match(await again(session, BY_ITSELF, stranger), /no such factory whose settings this person may change/);
		const writer = personOf();
		await assert.rejects(
			world.as(async (ctx) =>
				(await ctx.get(ChatRule, { session })).askFor({ person: writer, wanted: BY_ITSELF }, ctx),
			),
			/a session's own worker only/,
		);
		await world.cards(0);
	});

	it("refuses a session of the factory's own", async () => {
		const { factory }: Factory = await projectWithAFactory(world, location());
		const model = await world.model(["Done."]);
		await world.with(factory, (held, ctx) => held.changeSettings!({ model }, ctx));
		const item = issue();
		world.says(
			{ answer: { ...nothing, items: [item], actions: [start(item, { folder })] } },
			{ answer: { ...nothing, items: [item] } },
		);
		await world.only(factory, "code");
		const [line] = await world.board(factory, "the builder", ([row]) => (row?.building ?? null) !== null);
		assert.match(await again(line!.building!, BY_ITSELF), /Only a person's chat asks/);
	});

	it("takes the card back when the factory goes", async () => {
		const { workspace, factory } = await projectWithAFactory(world, location());
		await asks({ repository: BAKERY });
		await world.cards(1);
		await world.as(async (ctx) => {
			const place = await ctx.get(Workspace, { workspace });
			await until(place.state, () => place.removeThing !== undefined, within("Move there", ctx));
			await place.removeThing!({ thing: factory }, ctx);
		});
		await world.cards(0);
	});
});

describe("the card of a chat's request", () => {
	it("goes to its person alone, whoever else may answer the factory's cards", async () => {
		const made = await projectWithAFactory(world, location());
		const who = await bo(made, "editor", "viewer");
		await asks(BY_ITSELF);
		const { request } = await theCard();
		await world.cards(0, who);
		await assert.rejects(press(request, { choice: "Yes" }, who));
		assert.equal((await theCard()).request, request);
		assert.equal((await settings(made.factory)).merge, "ask");
	});

	it("goes to another person who asked, and not to the owner", async () => {
		const made = await projectWithAFactory(world, location());
		const who = await bo(made, "editor", "editor");
		const { session } = await asks({});
		assert.match(await again(session, BY_ITSELF, who.person), /A card in their Inbox asks/);
		const [card] = await world.cards(1, who);
		await world.cards(0);
		// The figures are the same for everybody, so they count no card that is one person's.
		const { waiting } = await world.with(made.factory, (held, ctx) => until(held.figures!, () => true, ctx));
		assert.equal(waiting, 0);
		// Nor does it stand in the way of anybody else, neither open nor refused.
		assert.match(await again(session, BY_ITSELF), /A card in their Inbox asks/);
		await press((await theCard()).request, { choice: "No" });
		await world.cards(0);
		await press(card!.request, { choice: "Yes" }, who);
		await merges(made.factory, "by-itself");
	});

	it("does nothing where it is from before an update, and says so", async () => {
		const { factory } = await projectWithAFactory(world, location());
		await asks(BY_ITSELF);
		const { request } = await theCard();
		const store = await openNodeSqliteDatabase(join(world.server.dataDir, "server", "store.sqlite"));
		await store.exec(`UPDATE "souliane.factory.store:souliane.factory.questions" SET "loop" = 'merge'`);
		await store.close();
		await world.restart();
		await press(request, { choice: "Yes" });
		await toldWhy(/The card was from before an update\./);
		assert.equal((await settings(factory)).merge, "ask");
	});

	it("goes where it is from before an update, once its person asks once more", async () => {
		await projectWithAFactory(world, location());
		const { session } = await asks(BY_ITSELF);
		const { request } = await theCard();
		const store = await openNodeSqliteDatabase(join(world.server.dataDir, "server", "store.sqlite"));
		await store.exec(`UPDATE "souliane.factory.store:souliane.factory.questions" SET "loop" = 'merge'`);
		await store.close();
		await world.restart();
		assert.match(await again(session, BY_ITSELF), /A card in their Inbox asks/);
		await comes("the new card alone", async () => (await theCard()).request !== request);
	});

	it("adds nothing where another person's yes came at the same moment and changed the list", async () => {
		const made = await projectWithAFactory(world, location());
		await world.with(made.factory, (held, ctx) => held.removeRepository!({ repository: SHOP }, ctx));
		await listed(made.factory, 0);
		const who = await bo(made, "editor", "editor");
		onGitHub({ repository: "acme/open", public: true }, { repository: BAKERY });
		const { session } = await asks({ repository: "acme/open" });
		await again(session, { repository: BAKERY }, who.person);
		const [theirs] = await world.cards(1, who);
		const { request } = await theCard();
		await Promise.all([press(request, { choice: "Yes" }), press(theirs!.request, { choice: "Yes" }, who)]);
		await listed(made.factory, 1);
		const told = async () => [...(await world.cardsNow()), ...(await world.cardsNow(who))];
		await comes("one told why not", async () =>
			(await told()).some((card) => JSON.stringify(card.input).includes("I know")),
		);
		await listed(made.factory, 1);
	});

	it("does nothing where its person may no longer change the settings, and tells them", async () => {
		const made = await projectWithAFactory(world, location());
		const who = await bo(made, "editor", "editor");
		const { session } = await asks({});
		await again(session, BY_ITSELF, who.person);
		const [card] = await world.cards(1, who);
		await setRole({ workspace: made.workspace, thing: made.factory }, who.person, "viewer");
		await press(card!.request, { choice: "Yes" }, who);
		const told = await comes("the second card", async () =>
			(await world.cards(1, who)).find(({ request }) => request !== card!.request),
		);
		assert.match(JSON.stringify(told.input), /has to be allowed to change its settings/);
		assert.equal((await settings(made.factory)).merge, "ask");
		await world.cards(0);
	});

	for (const [place, there] of [
		["viewer", "editor"],
		["editor", "viewer"],
	] as const)
		it(`isn't promised to who is ${place} of the place and ${there} of the factory`, async () => {
			const made = await projectWithAFactory(world, location());
			const who = await bo(made, place, there);
			const { session } = await asks({});
			assert.match(
				await again(session, BY_ITSELF, who.person),
				/no such factory whose settings this person may change/,
			);
			await world.cards(0, who);
			await world.cards(0);
		});
});
