// A factory whose code lives in a repository, on a real server with GitHub played: what stands there, the card, and what
// the factory says about it.

import assert from "node:assert/strict";
import { afterEach, beforeEach } from "node:test";
import { setTimeout as pause } from "node:timers/promises";
import { Request, until } from "@earendil-works/pi-roam/v1";
import { within } from "@earendil-works/pi-roam/v1/testing";
import { keyOf } from "../code-change.ts";
import { changesIn } from "../code-stored.ts";
import type { CodeSource } from "../code-sync.ts";
import type { FactoryId } from "../contract.ts";
import type { TextFile } from "../engine/code-repository.ts";
import { World } from "./kit.ts";

export const CODE = "acme/factory";

/** The server of the test at hand, and its factory. */
export let world: World;
export let factory: FactoryId;

/** Opens a server with a factory for each test of a file. */
export function withFactory(): void {
	beforeEach(async () => {
		world = await World.open();
		factory = await world.factory([], []);
	});
	afterEach(async () => {
		assert.deepEqual(world?.server.errors, []);
		await world?.close();
	});
}

/** What stands in the repository, at a commit of its own. */
let commits = 0;
export function there(parts: object, texts: readonly TextFile[] = []): void {
	commits += 1;
	const file = JSON.stringify({ format: "souliane.factory", version: 1, ...parts }, null, "\t");
	world.engine.code = { head: `c${commits}`, files: [{ path: "factory.json", text: `${file}\n` }, ...texts] };
}

export const follow = (repository: string | null) =>
	world.with(factory, (held, ctx) => held.followCode!({ repository }, ctx));

type Card = { readonly request: string; readonly changes: readonly string[]; readonly keys: readonly string[] };

/** The one open card. */
export async function theCard(): Promise<Card> {
	const [card] = await world.cards(1);
	const input: unknown = card?.input;
	assert.ok(typeof input === "object" && input !== null && "changes" in input && Array.isArray(input.changes));
	const changes = input.changes.map(String);
	return { request: card!.request, changes, keys: changesIn(changes).map(keyOf) };
}

/** The open card once it is so, for ten seconds at most: a newer one takes its place. */
export async function cardWith(isSo: (card: Card) => boolean): Promise<Card> {
	for (let looks = 0; looks < 100; looks += 1) {
		const card = await theCard();
		if (isSo(card)) return card;
		await pause(100);
	}
	return assert.fail("no such card came");
}

export const answer = (request: string, take: readonly string[]) =>
	world.as(async (ctx) =>
		(await ctx.get(Request, { request: request as never })).answer!({ answer: { take: [...take] } }, ctx),
	);

/** The source once it was looked at the way `done` asks for. */
export function source(what: string, done: (now: CodeSource) => boolean): Promise<CodeSource> {
	return world.with(factory, async (held, ctx) => {
		const found = await until(held.code!, (now) => now !== null && !now.looking && done(now), within(what, ctx));
		assert.ok(found !== null);
		return found;
	});
}

/** Looks now and waits until the newest commit was read. */
export async function look(): Promise<CodeSource> {
	await world.with(factory, (held, ctx) => held.lookAtCode!(ctx));
	const head = `c${commits}`;
	return source(`a look at ${head}`, ({ commit }) => commit?.head === head);
}

export const settings = () => world.with(factory, async (held, ctx) => until(held.settings!, () => true, ctx));
