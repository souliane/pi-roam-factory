// What a phone is told on a real server: a played ntfy server takes the messages, and the things that wait are real cards
// in the Inbox.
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
import { isAToken, MyPhone, PhoneServerKind, serverIn } from "../contract.ts";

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

let world: PiWorld;
let ntfy: Ntfy;
const realNow = Date.now;
beforeEach(async () => {
	ntfy = await new Ntfy().open();
	world = new PiWorld(await opened());
});
afterEach(async () => {
	Date.now = realNow;
	ntfy.close();
	assert.deepEqual(world.server.errors, []);
	await world.close();
});

/** Time goes on by `seconds`, in all. */
const later = (seconds: number) => {
	Date.now = () => realNow() + seconds * 1000;
};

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
/** What the person's page says about the last message, once `done` passes. */
async function failure(done: (now: string) => boolean): Promise<string> {
	for (let looks = 0; ; looks += 1) {
		const { failure: now } = await world.as(async (ctx) => until((await ctx.get(MyPhone, {})).mine, () => true, ctx));
		if (done(now)) return now;
		assert.ok(looks < 600, `it says ${now}`);
		await pause(100);
	}
}

/** Something that waits for `who` in the Inbox. */
async function waits(key: string, who: PersonId = world.owner.person): Promise<RequestId> {
	const input = { name: "Secret plan", text: "of acme/shop", document: null, session: null };
	const asked = {
		workspace: world.pi,
		input,
		why: "Secret plan",
		by: { kind: "person", person: who },
		to: [who] as PersonId[],
		key,
	} as const;
	const { request } = await asServer(async (ctx) => raiseAsServer(await ctx.get(Things, {}), LoopNews, asked, ctx));
	return request;
}
const settle = (request: RequestId) =>
	world.as(async (ctx) => (await ctx.get(Request, { request })).answer!({ answer: {} }, ctx));

async function told(count: number): Promise<readonly unknown[]> {
	for (let waited = 0; ntfy.got.length < count; waited += 1) {
		assert.ok(waited < 600, `${count} messages, there are ${ntfy.got.length}`);
		await pause(100);
	}
	return ntfy.got.map(({ body }) => body.message);
}

/** Long enough for the routine to have looked twice: what is new waits for the second look. */
const twoLooks = () => pause(45_000);

/** Each of these waits for several looks at the Inbox, twenty seconds apart, some over a restart: a minute and a half at best. */
const LOOKS = { timeout: 240_000 };

describe("a phone", () => {
	it(
		"hears once of what waits, how many and nothing else, and again of what is new, also after a restart",
		LOOKS,
		async () => {
			await setAddress(ntfy.address);
			await setTopic("mine");
			await waits("a");
			await waits("b");
			assert.deepEqual(await told(1), ["2 things wait for you"]);
			assert.deepEqual(ntfy.got[0], { token: undefined, body: { topic: "mine", message: "2 things wait for you" } });

			await waits("c");
			await world.restart();
			await twoLooks();
			assert.equal(ntfy.got.length, 1, "ten minutes lie between two");
			later(700);
			assert.deepEqual((await told(2)).at(-1), "3 things wait for you");
			later(1500);
			await twoLooks();
			assert.equal(ntfy.got.length, 2, "no reminder");
		},
	);

	it("hears nothing of what was answered at once, nor without a topic", LOOKS, async () => {
		await setAddress(ntfy.address);
		await setTopic("mine");
		await settle(await waits("a"));
		await waits("b");
		await setTopic("");
		await twoLooks();
		assert.deepEqual(ntfy.got, []);
		await setTopic("mine");
		assert.deepEqual(await told(1), ["1 thing waits for you"]);
	});

	it("hears only what waits for its own person", LOOKS, async () => {
		const other: PagePerson = await asServer((ctx) =>
			person(world.server, { name: "Ann", in: [world.pi], role: "editor" }, ctx),
		);
		await setAddress(ntfy.address);
		await setTopic("mine");
		await setTopic("anns", other);
		await waits("a", other.person);
		await told(1);
		await twoLooks();
		assert.deepEqual(
			ntfy.got.map(({ body }) => body.topic),
			["anns"],
		);
	});

	it(
		"is told at a later look when its Inbox couldn't be read, which is said and holds up nobody else",
		LOOKS,
		async (t) => {
			const log = t.mock.method(console, "error", () => undefined);
			const other: PagePerson = await asServer((ctx) =>
				person(world.server, { name: "Ann", in: [world.pi], role: "editor" }, ctx),
			);
			const { host } = world.server;
			let isShut = true;
			const root = host.root.bind(host);
			t.mock.method(host, "root", (async (fn: never, own: never, as?: { principal?: PiRoamPrincipal }) => {
				const who = as?.principal;
				if (isShut && who?.kind === "person" && who.person === world.owner.person)
					throw new Error("the Inbox is shut");
				return root(fn, own, as as never);
			}) as never);
			await setAddress(ntfy.address);
			await setTopic("mine");
			await setTopic("anns", other);
			await waits("a");
			await waits("b", other.person);
			await told(1);
			assert.deepEqual(
				ntfy.got.map(({ body }) => body.topic),
				["anns"],
			);
			const said = log.mock.calls.map((call) => call.arguments.join(" ")).join("\n");
			assert.match(said, /what waits for a person could not be read: Error: the Inbox is shut/);
			isShut = false;
			await told(2);
			assert.equal(ntfy.got[1]!.body.topic, "mine");
		},
	);

	it("is told ten minutes later when the server refuses, and why is on its person's page", LOOKS, async () => {
		ntfy.status = 403;
		await setAddress(ntfy.address);
		await setTopic("mine");
		await waits("a");
		assert.match(await failure((now) => now !== ""), /^The ntfy server refuses it/);
		ntfy.status = 200;
		await setToken("tk_good");
		later(700);
		await told(1);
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
