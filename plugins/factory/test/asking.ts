// A chat that asks a factory for something, and the person's card, for the tests of `ask_for`.
import assert from "node:assert/strict";
import {
	BACKGROUND_CONTEXT,
	type PersonId,
	Request,
	type SessionId,
	type ThingId,
	type TypedPath,
	until,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { person, thingsStore, within } from "@earendil-works/pi-roam/v1/testing";
import { ChatRule, type Wanted } from "../chat-rule.ts";
import type { FactoryId } from "../contract.ts";
import type { RepositoryEntry } from "../engine/shapes.ts";
import { bash, chatIn, type Factory, projectWithAFactory, script, shopForEachTest } from "./in-a-project.ts";
import { nothing, resultsOf, SHOP, type World } from "./kit.ts";

export const BAKERY = "acme/bakery";
export const DAY = 24 * 60 * 60_000;
export const BY_ITSELF: Wanted = { merge: "by-itself" };

export let world: World;
export let folder: string;
/** Gives each test of the calling file a world of its own, with the shop and the bakery on GitHub. */
export function askingForEachTest(): void {
	shopForEachTest((opened, shop) => {
		[world, folder] = [opened, shop];
		onGitHub({}, { repository: BAKERY });
	});
}

export const location = () => ({ machine: world.machine, folder: folder as TypedPath });

/** What the sign-in may write to from now on: the shop, private as all here unless said otherwise. */
export function onGitHub(...entries: readonly Partial<RepositoryEntry>[]): void {
	const plain = { repository: SHOP, url: "https://github.com/acme/shop", public: false, archived: false, fork: false };
	world.engine.listed = { repositories: entries.map((entry) => ({ ...plain, ...entry })) };
}

/** What a chat of the person's in Pi hears when it asks for `wanted`, and its session. */
export async function asks(wanted: object): Promise<{ readonly said: string; readonly session: SessionId }> {
	const call = `return await tools.souliane__factory__factory__ask_for(${JSON.stringify(wanted)});`;
	const session = await chatIn(world, world.pi, location(), await world.model([script(call), "Done."]));
	const [said] = resultsOf(await world.transcript(session, "the answer", (now) => resultsOf(now).length > 0));
	return { said: said!, session };
}

/** The same without a chat's agent, from the worker of `session`, where `person` wrote last. */
export async function again(session: SessionId, wanted: Wanted, writer = personOf()): Promise<string> {
	const worker = await world.server.client({ kind: "worker", session }, BACKGROUND_CONTEXT);
	const asked = worker.root(
		async (ctx) => (await ctx.get(ChatRule, { session })).askFor({ person: writer, wanted }, ctx),
		BACKGROUND_CONTEXT,
	);
	return asked.then(
		({ text }) => text,
		(error: Error) => error.message,
	);
}

export function personOf(): PersonId {
	assert.ok(world.owner.kind === "person");
	return world.owner.person;
}

/** A factory in its project with a model, Coding on. */
export async function working() {
	const made = await projectWithAFactory(world, location());
	const model = await world.model([bash("sleep 600"), "Done."]);
	await world.with(made.factory, (held, ctx) => held.changeSettings!({ model }, ctx));
	world.says({ answer: nothing });
	await world.only(made.factory, "code");
	return made;
}

export async function theCard() {
	const [card] = await world.cards(1);
	const { text, choices } = card!.input as unknown as { readonly text: string; readonly choices: readonly string[] };
	return { request: card!.request, text, choices };
}

export const press = (
	request: string,
	answer: { readonly choice?: string; readonly words?: string },
	who = world.owner,
) =>
	world.as(async (ctx) => {
		const { answer: send } = await ctx.get(Request, { request: request as never });
		if (send === undefined) throw new Error("not theirs to answer");
		return send({ answer }, ctx);
	}, who);

export const settings = (factory: FactoryId) =>
	world.with(factory, (held, ctx) => until(held.settings!, () => true, ctx));
export const merges = (factory: FactoryId, merge: string) =>
	world.with(factory, (held, ctx) =>
		until(held.settings!, (now) => now.merge === merge, within("how it merges", ctx)),
	);
export const listed = (factory: FactoryId, count: number) =>
	world.with(factory, async (held, ctx) => {
		const rows = await until(held.repositories!, ({ length }) => length === count, within("its list", ctx));
		return rows.map(({ repository }) => repository);
	});

/** The second card, after a yes that couldn't be done; it goes with its one button. */
export async function toldWhy(why: RegExp): Promise<void> {
	let card = await theCard();
	for (let tries = 0; card.choices.length > 1 && tries < 100; tries += 1) {
		await new Promise((done) => setTimeout(done, 50));
		card = await theCard();
	}
	assert.deepEqual(card.choices, ["I know"]);
	assert.match(card.text, /^Nothing was changed, though you said yes to “/);
	assert.match(card.text, why);
	await press(card.request, { choice: "I know" });
	await world.cards(0);
}

/** What the tool says, asked again in the same chat. */
export const DONE = /Done, without a card/;

/** Another person, with a role in the project and one of their own at the factory. */
export async function bo({ workspace, factory }: Factory, place: "viewer" | "editor", there: "viewer" | "editor") {
	const who = await person(world.server, { name: "Bo", in: [workspace], role: place }, BACKGROUND_CONTEXT);
	await setRole({ workspace, thing: factory }, who.person, there);
	return who;
}

export async function setRole(
	at: { readonly workspace: WorkspaceId; readonly thing: ThingId },
	who: PersonId,
	role: "viewer" | "editor",
) {
	const store = await thingsStore(world.server.host, BACKGROUND_CONTEXT);
	const by = { kind: "plugin", plugin: "pi.testing" as never } as const;
	const party = { kind: "person", person: who } as const;
	await store.setRole({ ...at, party, role, source: { kind: "manual" }, by }, BACKGROUND_CONTEXT);
}
