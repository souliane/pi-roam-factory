// What a loop's cards do to a phone: only one that asks something rings, and news is counted where something else does.
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { type Ctx, type PiRoamPrincipal, Request, type RequestId } from "@earendil-works/pi-roam/v1";
import {
	at,
	close,
	HOURS_12,
	here,
	looks,
	loopCard,
	MINUTES_10,
	news,
	ntfy,
	open,
	setAddress,
	setTopic,
	told,
	waits,
	world,
} from "./kit.ts";

beforeEach(async () => {
	await open();
	await setAddress(ntfy.address);
	await setTopic("mine");
});
afterEach(close);

describe("a loop's card", () => {
	it("rings for nobody where it is news, and is counted where something else rings", async () => {
		await news("a");
		at(MINUTES_10);
		await looks(2);
		assert.deepEqual(told(), []);
		await waits("b");
		await looks(2);
		assert.deepEqual(told(), ["1 thing waits for you, 1 piece of news"]);
		await news("c");
		at(MINUTES_10 + HOURS_12);
		await looks(2);
		assert.equal(ntfy.got.length, 1, "news is nothing new to wait for, after twelve hours either");
		await here();
		await waits("d");
		at(2 * MINUTES_10 + HOURS_12);
		await looks(2);
		assert.deepEqual(told().slice(1), ["2 things wait for you, 2 pieces of news"]);
	});

	it("that asks rings as any thing does, also one from before loops said whether they ask", async () => {
		await loopCard("a", { asks: true });
		at(MINUTES_10);
		await looks(2);
		assert.deepEqual(told(), ["1 thing waits for you"]);
		await here();
		await loopCard("b");
		at(2 * MINUTES_10);
		await looks(2);
		assert.deepEqual(told().slice(1), ["2 things wait for you"]);
	});

	it("is read once, however often the Inbox is looked at", async (t) => {
		const { host } = world.server;
		const root = host.root.bind(host);
		const read: (RequestId | undefined)[] = [];
		t.mock.method(host, "root", ((fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<unknown>, own: never, as: never) =>
			root(
				(ctx) => {
					const get = ctx.get.bind(ctx) as (...args: unknown[]) => never;
					t.mock.method(ctx, "get", ((token: unknown, params: { readonly request?: RequestId }) => {
						if (token === Request) read.push(params.request);
						return get(token, params);
					}) as never);
					return fn(ctx);
				},
				own,
				as,
			)) as never);
		await news("a");
		await loopCard("b", { asks: true });
		await waits("c");
		at(MINUTES_10);
		await looks(3);
		assert.deepEqual(told(), ["2 things wait for you, 1 piece of news"]);
		assert.equal(read.length, 2, "one read for each of the loop's cards, none for the question");
		assert.equal(new Set(read).size, 2);
	});
});
