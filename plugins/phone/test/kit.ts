// A phone's server with a played ntfy server, for the phone's tests: the things that wait are real cards in the Inbox,
// and the test sets the clock.
import assert from "node:assert/strict";
import { setTimeout as pause } from "node:timers/promises";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	type IdOf,
	type KindName,
	type PersonId,
	type PiRoamPrincipal,
	Question,
	Request,
	type RequestId,
	until,
} from "@earendil-works/pi-roam/v1";
import { OneThing, raiseAsServer, Things } from "@earendil-works/pi-roam/v1/server";
import { LoopNews } from "../../loops/contract.ts";
import { opened, PiWorld } from "../../shared/test/pi-world.ts";
import { MyPhone, PageHere, PhoneServerKind } from "../contract.ts";
import { Ntfy } from "./ntfy.ts";

/** Between two looks at the Inbox: the one timer of this length here. It doesn't run by itself: `looks` ends it. */
const LOOK_MS = 20_000;
let endPause: (() => void) | undefined;
const realTimeout = globalThis.setTimeout;
function heldTimeout(fn: () => void, ms?: number, ...args: readonly unknown[]) {
	if (ms !== LOOK_MS) return Reflect.apply(realTimeout, globalThis, [fn, ms, ...args]);
	endPause = fn;
	// Never runs out, can be cleared as any other, and doesn't keep the test's process from ending.
	return realTimeout(() => undefined, 2 ** 31 - 1).unref();
}

/** Has the routine look `count` times, each to its end. */
export async function looks(count: number): Promise<void> {
	for (let left = count; left >= 0; left -= 1) {
		for (let waited = 0; endPause === undefined; waited += 1) {
			assert.ok(waited < 3000, "the routine looks no more");
			await pause(10);
		}
		if (left === 0) return;
		const end = endPause;
		endPause = undefined;
		end();
	}
}

export let world: PiWorld;
export let ntfy: Ntfy;
const realNow = Date.now;

/** A new server, with the clock at 0: before each test. */
export async function open(): Promise<void> {
	endPause = undefined;
	globalThis.setTimeout = heldTimeout as typeof setTimeout;
	ntfy = await new Ntfy().open();
	world = new PiWorld(await opened());
	zero = realNow();
	at(0);
}

/** After each test: nothing may have gone wrong on the server. */
export async function close(): Promise<void> {
	Date.now = realNow;
	globalThis.setTimeout = realTimeout;
	ntfy.close();
	assert.deepEqual(world.server.errors, []);
	await world.close();
}

/** The clock stands still at `seconds` after the test's beginning, until it is set again. */
let zero = 0;
export const at = (seconds: number) => {
	Date.now = () => zero + seconds * 1000;
};
export const MINUTES_10 = 600;
export const HOURS_12 = 12 * 3600;

export const asServer = <T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) => world.server.host.root(fn, context);

export async function thingOf(kind: KindName): Promise<string> {
	return asServer(async (ctx) => until((await ctx.get(OneThing, { kind })).thing, (thing) => thing !== "", ctx));
}

export type ServerId = IdOf<typeof PhoneServerKind>;
export const serverHeld = (thing: ServerId, ctx: Ctx<PiRoamPrincipal>) =>
	ctx.get(PhoneServerKind.contract, { workspace: world.pi, thing });

export async function admin<T>(
	fn: (held: Awaited<ReturnType<typeof serverHeld>>, ctx: Ctx<PiRoamPrincipal>) => Promise<T>,
) {
	const thing = (await thingOf(PhoneServerKind.name)) as ServerId;
	return world.as(async (ctx) => fn(await serverHeld(thing, ctx), ctx));
}

export const setAddress = (address: string) => admin((held, ctx) => held.setAddress!({ address }, ctx));
export const setTopic = (topic: string, who: PiRoamPrincipal = world.owner) =>
	world.as(async (ctx) => (await ctx.get(MyPhone, {})).setTopic({ topic }, ctx), who);
/** What a page of `who` says while it is used; `inbox`: it shows the Inbox. */
export const here = (inbox = false, who: PiRoamPrincipal = world.owner) =>
	world.as(async (ctx) => (await ctx.get(PageHere, {})).here({ inbox }, ctx), who);

const raised = (who: PersonId, key: string) =>
	({
		workspace: world.pi,
		why: "Secret plan",
		by: { kind: "person", person: who },
		to: [who] as PersonId[],
		key,
	}) as const;

/** A card that waits for `who`'s answer in the Inbox. */
export async function waits(key: string, who: PersonId = world.owner.person): Promise<RequestId> {
	const asked = { ...raised(who, key), input: { question: "Secret plan of acme/shop?" } };
	const { request } = await asServer(async (ctx) => raiseAsServer(await ctx.get(Things, {}), Question, asked, ctx));
	return request;
}
/** A loop's card in the Inbox of the owner; `said`: whether it asks, left out as on a card from before it said so. */
export async function loopCard(key: string, said: { readonly asks?: boolean } = {}): Promise<void> {
	const input = { name: "Secret plan", text: "of acme/shop", document: null, session: null, ...said };
	const asked = { ...raised(world.owner.person, key), input };
	await asServer(async (ctx) => raiseAsServer(await ctx.get(Things, {}), LoopNews, asked, ctx));
}
/** A loop's news: it only waits to be put away. */
export const news = (key: string) => loopCard(key, { asks: false });
export const settle = (request: RequestId) =>
	world.as(async (ctx) => (await ctx.get(Request, { request })).answer!({ answer: { text: "No" } }, ctx));

/** What the phone was told, in all. */
export const told = () => ntfy.got.map(({ body }) => body.message);

export async function restart(): Promise<void> {
	endPause = undefined;
	await world.restart();
}
