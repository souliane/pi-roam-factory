// What a phone is told on a real server, and when: a played ntfy server takes the messages, the things that wait are real
// cards in the Inbox, and the test sets the clock.
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, it } from "node:test";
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
import { type PublicAddressId, PublicAddressKind } from "@earendil-works/pi-roam/v1/public-address";
import { OneThing, raiseAsServer, Things } from "@earendil-works/pi-roam/v1/server";
import { Secrets } from "@earendil-works/pi-roam/v1/server/secrets";
import { type PagePerson, person, within } from "@earendil-works/pi-roam/v1/testing";
import { LoopNews } from "../../loops/contract.ts";
import { opened, PiWorld } from "../../shared/test/pi-world.ts";
import { isAToken, MyPhone, PageHere, PhoneServerKind, serverIn } from "../contract.ts";

type Got = { readonly token: string | undefined; readonly body: Record<string, unknown> };

/** The ntfy server the test plays. */
class Ntfy {
	readonly got: Got[] = [];
	status = 200;
	readonly #server: Server = createServer(async (request, response) => {
		let text = "";
		for await (const part of request) text += part;
		if (this.status === 200) this.got.push({ token: request.headers.authorization, body: JSON.parse(text) });
		response.writeHead(this.status, { location: "http://127.0.0.1:1/" }).end("{}");
	});

	async open(): Promise<this> {
		this.#server.listen(0, "127.0.0.1");
		await once(this.#server, "listening");
		return this;
	}

	get address(): string {
		return `http://127.0.0.1:${(this.#server.address() as AddressInfo).port}`;
	}

	close(): void {
		this.#server.close();
		this.#server.closeAllConnections();
	}
}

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
async function looks(count: number): Promise<void> {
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

let world: PiWorld;
let ntfy: Ntfy;
const realNow = Date.now;
beforeEach(async () => {
	endPause = undefined;
	globalThis.setTimeout = heldTimeout as typeof setTimeout;
	ntfy = await new Ntfy().open();
	world = new PiWorld(await opened());
	zero = realNow();
	at(0);
});
afterEach(async () => {
	Date.now = realNow;
	globalThis.setTimeout = realTimeout;
	ntfy.close();
	assert.deepEqual(world.server.errors, []);
	await world.close();
});

/** The clock stands still at `seconds` after the test's beginning, until it is set again. */
let zero = 0;
const at = (seconds: number) => {
	Date.now = () => zero + seconds * 1000;
};
const MINUTES_10 = 600;
const HOURS_12 = 12 * 3600;

const asServer = <T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) => world.server.host.root(fn, context);

async function thingOf(kind: KindName): Promise<string> {
	return asServer(async (ctx) => until((await ctx.get(OneThing, { kind })).thing, (thing) => thing !== "", ctx));
}

type ServerId = IdOf<typeof PhoneServerKind>;
const serverHeld = (thing: ServerId, ctx: Ctx<PiRoamPrincipal>) =>
	ctx.get(PhoneServerKind.contract, { workspace: world.pi, thing });

async function admin<T>(fn: (held: Awaited<ReturnType<typeof serverHeld>>, ctx: Ctx<PiRoamPrincipal>) => Promise<T>) {
	const thing = (await thingOf(PhoneServerKind.name)) as ServerId;
	return world.as(async (ctx) => fn(await serverHeld(thing, ctx), ctx));
}

const setAddress = (address: string) => admin((held, ctx) => held.setAddress!({ address }, ctx));
const setToken = (token: string) => admin((held, ctx) => held.setToken!({ token }, ctx));
const sender = () => admin((held, ctx) => until(held.sender!, () => true, within("the server", ctx)));

const setTopic = (topic: string, who: PiRoamPrincipal = world.owner) =>
	world.as(async (ctx) => (await ctx.get(MyPhone, {})).setTopic({ topic }, ctx), who);
const test = () => world.as(async (ctx) => (await ctx.get(MyPhone, {})).test(ctx));
/** What a page of `who` says while it is used; `inbox`: it shows the Inbox. */
const here = (inbox = false, who: PiRoamPrincipal = world.owner) =>
	world.as(async (ctx) => (await ctx.get(PageHere, {})).here({ inbox }, ctx), who);
/** What the person's page says about the last message, once `done` passes. */
async function failure(done: (now: string) => boolean): Promise<string> {
	for (let looks = 0; ; looks += 1) {
		const { failure: now } = await world.as(async (ctx) => until((await ctx.get(MyPhone, {})).mine, () => true, ctx));
		if (done(now)) return now;
		assert.ok(looks < 600, `it says ${now}`);
		await pause(100);
	}
}

const raised = (who: PersonId, key: string) =>
	({
		workspace: world.pi,
		why: "Secret plan",
		by: { kind: "person", person: who },
		to: [who] as PersonId[],
		key,
	}) as const;

/** A card that waits for `who`'s answer in the Inbox. */
async function waits(key: string, who: PersonId = world.owner.person): Promise<RequestId> {
	const asked = { ...raised(who, key), input: { question: "Secret plan of acme/shop?" } };
	const { request } = await asServer(async (ctx) => raiseAsServer(await ctx.get(Things, {}), Question, asked, ctx));
	return request;
}
/** A loop's news in the Inbox of the owner: it only waits to be put away. */
async function news(key: string): Promise<void> {
	const input = { name: "Secret plan", text: "of acme/shop", document: null, session: null };
	const asked = { ...raised(world.owner.person, key), input };
	await asServer(async (ctx) => raiseAsServer(await ctx.get(Things, {}), LoopNews, asked, ctx));
}
const settle = (request: RequestId) =>
	world.as(async (ctx) => (await ctx.get(Request, { request })).answer!({ answer: { text: "No" } }, ctx));

/** What the phone was told, in all. */
const told = () => ntfy.got.map(({ body }) => body.message);

const ann = (): Promise<PagePerson> =>
	asServer((ctx) => person(world.server, { name: "Ann", in: [world.pi], role: "editor" }, ctx));

async function restart(): Promise<void> {
	endPause = undefined;
	await world.restart();
}

describe("a phone", () => {
	beforeEach(async () => {
		await setAddress(ntfy.address);
		await setTopic("mine");
	});

	it("hears nothing in an hour at work, once after leaving, and once again after the next visit", async () => {
		const cards: RequestId[] = [];
		// A page speaks every minute; every fifth is enough to be there.
		for (let card = 0; card < 10; card += 1) {
			at(card * 360);
			await here();
			cards.push(await waits(`work ${card}`));
			await looks(2);
		}
		const left = 9 * 360;
		for (const card of cards.slice(2)) await settle(card);
		at(left + MINUTES_10 - 1);
		await looks(2);
		assert.deepEqual(told(), [], "not before ten minutes away");
		at(left + MINUTES_10);
		await looks(1);
		assert.deepEqual(told(), ["2 things wait for you"]);
		assert.deepEqual(ntfy.got[0], { token: undefined, body: { topic: "mine", message: "2 things wait for you" } });

		for (let card = 0; card < 5; card += 1) await waits(`away ${card}`);
		at(left + 3600);
		await looks(2);
		assert.equal(ntfy.got.length, 1, "one message for each absence");

		await here();
		at(left + 3660);
		await here();
		await waits("after the visit");
		at(left + 3660 + MINUTES_10);
		await looks(2);
		assert.deepEqual(told().slice(1), ["8 things wait for you"]);
	});

	it("hears one more only after twelve hours, and only of something new", async () => {
		await waits("a");
		at(MINUTES_10);
		await looks(2);
		await waits("b");
		at(MINUTES_10 + HOURS_12 - 1);
		await looks(2);
		assert.deepEqual(told(), ["1 thing waits for you"]);
		at(MINUTES_10 + HOURS_12);
		await looks(1);
		assert.deepEqual(told().slice(1), ["2 things wait for you"]);
		at(MINUTES_10 + 2 * HOURS_12);
		await looks(2);
		assert.equal(ntfy.got.length, 2, "no reminder");
	});

	it("is never told of what its person saw open in the Inbox", async () => {
		const first = await waits("a");
		await waits("b");
		await news("seen");
		await here(true);
		// Said again while it stays open: nothing new to keep.
		await here(true);
		at(MINUTES_10);
		await looks(2);
		assert.deepEqual(told(), []);
		await settle(first);
		await waits("c");
		await looks(2);
		assert.deepEqual(told(), ["2 things wait for you, 1 piece of news"], "what was seen counts, it is no reason");
	});

	it("hears of a loop's news as of a card, and how much of it there is by itself", async () => {
		await news("a");
		at(MINUTES_10);
		await looks(2);
		assert.deepEqual(told(), ["1 piece of news"]);
		await here();
		await news("b");
		await waits("c");
		await waits("d");
		at(2 * MINUTES_10 - 1);
		await looks(2);
		assert.equal(ntfy.got.length, 1, "none while in Pi");
		at(2 * MINUTES_10);
		await looks(1);
		assert.deepEqual(told().slice(1), ["2 things wait for you, 2 pieces of news"]);
	});

	it("hears the number of all that waits when it is sent, also past a page of the Inbox", async () => {
		const cards: RequestId[] = [];
		for (let card = 0; card < 102; card += 1) cards.push(await waits(`card ${card}`));
		await looks(2);
		await settle(cards[0]!);
		at(MINUTES_10);
		await looks(1);
		assert.deepEqual(told(), ["101 things wait for you"]);
	});

	it("hears nothing of what was answered before it was due, nor without a topic", async () => {
		const answered = await waits("a");
		await looks(1);
		at(MINUTES_10 - 1);
		await settle(answered);
		at(MINUTES_10);
		await looks(2);
		assert.deepEqual(told(), []);
		await setTopic("");
		await here(true);
		await waits("b");
		at(3 * MINUTES_10);
		await looks(2);
		assert.deepEqual(told(), []);
		await setTopic("mine");
		await looks(2);
		assert.deepEqual(told(), ["1 thing waits for you"]);
	});

	it("takes a start of Pi for no absence, and keeps to the one message of an absence across it", async () => {
		await waits("a");
		at(MINUTES_10);
		await restart();
		await looks(2);
		at(2 * MINUTES_10 - 1);
		await looks(2);
		assert.deepEqual(told(), [], "nobody has been seen since the start: ten minutes from it on");
		at(2 * MINUTES_10);
		await looks(1);
		assert.deepEqual(told(), ["1 thing waits for you"]);
		await waits("b");
		await restart();
		at(4 * MINUTES_10);
		await looks(3);
		assert.equal(ntfy.got.length, 1, "nobody seen is no absence of twelve hours");
		await here();
		at(5 * MINUTES_10);
		await looks(2);
		assert.deepEqual(told().slice(1), ["2 things wait for you"]);
	});

	it("hears only what waits for its own person, and only while that one is away", async () => {
		const other = await ann();
		await setTopic("anns", other);
		await waits("mine");
		await waits("anns", other.person);
		at(MINUTES_10);
		await here();
		await looks(3);
		assert.deepEqual(
			ntfy.got.map(({ body }) => [body.topic, body.message]),
			[["anns", "1 thing waits for you"]],
		);
	});

	it("is told at a later look when its Inbox couldn't be read, which is said and holds up nobody else", async (t) => {
		const log = t.mock.method(console, "error", () => undefined);
		const other = await ann();
		const { host } = world.server;
		let isShut = true;
		const root = host.root.bind(host);
		t.mock.method(host, "root", (async (fn: never, own: never, as?: { principal?: PiRoamPrincipal }) => {
			const who = as?.principal;
			if (isShut && who?.kind === "person" && who.person === world.owner.person)
				throw new Error("the Inbox is shut");
			return root(fn, own, as as never);
		}) as never);
		await setTopic("anns", other);
		await waits("a");
		await waits("b", other.person);
		at(MINUTES_10);
		await looks(2);
		assert.deepEqual(
			ntfy.got.map(({ body }) => body.topic),
			["anns"],
		);
		const said = log.mock.calls.map((call) => call.arguments.join(" ")).join("\n");
		assert.match(said, /what waits for a person could not be read: Error: the Inbox is shut/);
		isShut = false;
		await looks(2);
		assert.equal(ntfy.got[1]!.body.topic, "mine");
	});

	it("counts a message that didn't go out as none: it is tried again, and why is on its person's page", async () => {
		ntfy.status = 403;
		await waits("a");
		at(MINUTES_10);
		await looks(2);
		assert.match(await failure((now) => now !== ""), /^The ntfy server refuses it/);
		ntfy.status = 200;
		await setToken("tk_good");
		await here();
		at(2 * MINUTES_10 - 1);
		await looks(1);
		assert.deepEqual(told(), [], "not tried again at once");
		at(2 * MINUTES_10);
		await looks(1);
		assert.equal(ntfy.got[0]!.token, "Bearer tk_good");
		await failure((now) => now === "");
	});
});

describe("a test", () => {
	it("goes out at once, with a link to the Inbox where Pi has an address", async () => {
		await assert.rejects(test(), /notReady/);
		await setAddress(ntfy.address);
		await assert.rejects(test(), /notReady/);
		await setTopic("mine");
		const thing = (await thingOf(PublicAddressKind.name)) as PublicAddressId;
		await world.as(async (ctx) => {
			const held = await ctx.get(PublicAddressKind.contract, { workspace: world.pi, thing });
			await held.change!({ add: ["pi.example.com"] }, ctx);
		});
		await test();
		const click = `https://pi.example.com/w/${world.pi}/-/~inbox?app=pi.coding.app`;
		assert.deepEqual(ntfy.got[0]!.body, {
			topic: "mine",
			message: "This is a test. Your phone hears from Pi.",
			click,
		});
	});

	it("says why it didn't go out, and follows no redirect", async () => {
		await setAddress(ntfy.address);
		await setTopic("mine");
		for (const [status, why] of [
			[401, /refuses it/],
			[302, /with the error 302/],
			[500, /with the error 500/],
		] as const) {
			ntfy.status = status;
			await assert.rejects(test(), why);
		}
		ntfy.close();
		await assert.rejects(test(), /can't be reached/);
	});
});

it("a token that can't be read any more sends nothing, and says so to the person and in the log", async (t) => {
	const log = t.mock.method(console, "error", () => undefined);
	await setAddress(ntfy.address);
	await setToken("tk_good");
	await setTopic("mine");
	const thing = (await thingOf(PhoneServerKind.name)) as ServerId;
	await asServer(async (ctx) => (await ctx.get(Secrets, {})).keepOnly({ thing }, ctx));
	await assert.rejects(test(), /Something went wrong here; Pi's log says what/);
	assert.deepEqual(ntfy.got, [], "it isn't tried without the token");
	assert.match(String(log.mock.calls[0]?.arguments[0]), /souliane\.phone: a message could not be sent/);
});

describe("the server", () => {
	it("keeps a token nobody sees again, and forgets it with the address it was for", async () => {
		await setAddress(ntfy.address);
		await assert.rejects(setToken("two words"), /noToken/);
		await setToken("tk_old");
		await setToken("tk_good");
		assert.deepEqual(await sender(), { address: ntfy.address, hasToken: true });
		await setAddress("ntfy.example.com");
		assert.deepEqual(await sender(), { address: "https://ntfy.example.com", hasToken: false });
		await assert.rejects(setAddress("http://ntfy.example.com"), /noAddress/);
		await setAddress("");
		assert.deepEqual(await sender(), { address: "", hasToken: false });
	});

	it("is an admin's alone, and a phone a person's", async () => {
		const editor: PagePerson = await asServer((ctx) =>
			person(world.server, { name: "Ann", in: [world.pi], role: "editor" }, ctx),
		);
		const thing = (await thingOf(PhoneServerKind.name)) as ServerId;
		await assert.rejects(
			world.as(async (ctx) => {
				const held = await serverHeld(thing, ctx);
				await until(held.sender!, () => true, within("the server", ctx));
			}, editor),
		);
		await assert.rejects(
			asServer(async (ctx) => (await ctx.get(MyPhone, {})).test(ctx)),
			/only a person has a phone/,
		);
		await assert.rejects(
			asServer(async (ctx) => (await ctx.get(PageHere, {})).here({ inbox: false }, ctx)),
			/only a person has a phone/,
		);
	});

	it("is reached by https, but for one on this machine, and a token has to fit into a header", () => {
		const right = [
			"ntfy.example.com",
			"https://10.0.0.2:8080/",
			"http://127.0.0.1:2586",
			"http://localhost",
			"http://[::1]:80",
			"",
		];
		assert.deepEqual(right.map(serverIn), [
			"https://ntfy.example.com",
			"https://10.0.0.2:8080",
			"http://127.0.0.1:2586",
			"http://localhost",
			"http://[::1]",
			"",
		]);
		for (const wrong of [
			"http://ntfy.example.com",
			"http://169.254.169.254",
			"http://localhost.example.com",
			"http://localhost@example.com",
			"ftp://x",
			"https://a:b@x.com",
			"https://x.com/a",
			"a b",
		])
			assert.equal(serverIn(wrong), undefined, wrong);
		assert.deepEqual(["tk_1", "", "a b", "a\nb", "ü", "x".repeat(501)].map(isAToken), [
			true,
			false,
			false,
			false,
			false,
			false,
		]);
	});
});
