// The plugin's store: the ntfy server, each person's topic, and the routine that tells a phone when something new waits.
// It checks no caller: what is over it does (`server.ts`).

import {
	arr,
	bool,
	type ColumnsOf,
	type Context,
	type Ctx,
	EpochMs,
	epochNow,
	eq,
	type FacetHost,
	json,
	method,
	NO_TIME,
	obj,
	PersonId,
	type PiRoamPrincipal,
	queries,
	query,
	RequestInbox,
	type RowOf,
	reportError,
	type StoreSelf,
	sleep,
	str,
	ThingId,
} from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { People, PublicAddresses, ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { Secrets, withSecret } from "@earendil-works/pi-roam/v1/server/secrets";
import { all } from "../shared/all.ts";
import { asPerson } from "../shared/as-person.ts";
import { say, send } from "./ntfy.ts";
import { phonePlugin } from "./plugin.ts";

type Own = Ctx<PiRoamPrincipal>;

/** The ntfy server; `""`: none. `token`: where the access token is in Pi's Secrets, as a secret of `thing`. */
export const Sender = phonePlugin.document("sender", {
	schema: obj({ address: str(), thing: str<ThingId | "">(), token: str() }),
	version: 1,
	persist: true,
	// One small value: a checkpoint each time keeps it a single row.
	checkpointWhen: () => true,
	initial: () => ({ address: "", thing: "" as const, token: "" }),
});

/** The people who wrote a topic. */
export const Phones = phonePlugin.table("phones", {
	version: 1,
	columns: {
		person: PersonId,
		topic: str(),
		/** The waiting things it was told of, the newest first: each only once. */
		told: json(arr(str()), { version: 1 }),
		/** When a message was sent last, or tried; 0: never. */
		triedAt: EpochMs,
		/** Why it didn't go out, in a sentence; `""`: it did. */
		failure: str(),
	},
	key: ["person"],
});

type Phone = RowOf<ColumnsOf<typeof Phones>>;

export const PhoneStore = phonePlugin.local("store", {
	version: 1,
	params: {},
	members: {
		sender: obj({ address: str(), hasToken: bool() }),
		phones: queries(obj({ topic: str(), failure: str() }), { of: obj({ person: PersonId }) }),
		/** `thing`: whose secret the token is. */
		setSender: method(obj({ thing: ThingId, address: str(), token: str() })),
		setTopic: method(obj({ person: PersonId, topic: str() })),
		/** Sends a test now; answers why it didn't go out, `""`: it did. */
		test: method(obj({ person: PersonId }), str()),
	},
});

/** What just came waits for the next look: more often comes behind it, and who sits at Pi answers it before that. */
const LOOK_MS = 20_000;

/** Between two messages, also after one that didn't go out. */
const APART_MS = 10 * 60_000;

/** So many things are remembered as told; a page of the Inbox has at most a hundred, the newest first. */
const TOLD_MAX = 1000;
const PAGE = 100;

/** Serves `PhoneStore` on `host`. */
export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(PhoneStore, (_params, self) => {
		const parts = openParts(self);
		const { sender, phones, asServer } = parts;
		self.onLive((ctx) => keepTelling(parts, ctx));
		return {
			sender: self.derive([sender], ([{ address, token }]) => ({ address, hasToken: token !== "" })),
			phones: self.queries(
				phones,
				{ map: ({ topic, failure }) => ({ topic, failure }) },
				{ of: ({ person }) => query(Phones).where((row) => eq(row.person, person)) },
			),
			setSender: ({ thing, address, token: secret }, ctx) =>
				asServer(async (own) => {
					const { token: before } = sender.value;
					const secrets = await own.get(Secrets, {});
					const value = new TextEncoder().encode(secret);
					const token = secret === "" ? "" : await secrets.put({ thing, value }, own);
					await sender.change((draft) => {
						Object.assign(draft, { address, thing, token });
					}, own);
					if (before !== "") await secrets.remove({ thing, token: before }, own);
					return null;
				}, ctx),
			setTopic: ({ person, topic }, ctx) =>
				self.tx(async (tx) => {
					const told = (await tx.get(phones, { person }))?.told ?? [];
					tx.put(phones, { person, topic, told, triedAt: NO_TIME, failure: "" });
					return null;
				}, ctx),
			test: async ({ person }, ctx) => {
				const topic = (await self.tx((tx) => tx.get(phones, { person }), ctx))?.topic ?? "";
				return asServer((own) => deliver(parts, topic, say("testing"), own), ctx);
			},
		};
	});
}

type Parts = ReturnType<typeof openParts>;

function openParts(self: StoreSelf<PiRoamPrincipal>) {
	const runtime = self.registry(ServerRuntime);
	return {
		self,
		sender: self.document(Sender),
		phones: self.table(Phones),
		addresses: self.registry(PublicAddresses),
		host: () => runtime.value.host,
		asServer: <T>(fn: (ctx: Own) => Promise<T>, ctx: Context) => runtime.value.host.root(fn, ctx),
	};
}

async function keepTelling(parts: Parts, ctx: Own): Promise<void> {
	const { self, sender, phones } = parts;
	/** What waited for each person at the look before. */
	const before = new Map<PersonId, readonly string[]>();
	for (; ; await sleep(LOOK_MS, ctx)) {
		if (sender.value.address === "") continue;
		for (const phone of await self.tx((tx) => all(tx.rows(phones, query(Phones))), ctx))
			try {
				await lookFor(parts, phone, before, ctx);
			} catch (error) {
				ctx.abortSignal?.throwIfAborted();
				reportError("souliane.phone: what waits for a person could not be read", error, ctx);
			}
	}
}

/** Tells `phone` of what is new and waited at the look `before`, too. */
async function lookFor(parts: Parts, phone: Phone, before: Map<PersonId, readonly string[]>, ctx: Own): Promise<void> {
	const { self, phones, host } = parts;
	const { person, topic, told, triedAt } = phone;
	if (topic === "") return;
	if ((await (await ctx.get(People, {})).named({ person }, ctx)) === null)
		return self.tx(async (tx) => tx.delete(phones, { person }), ctx);
	// In their own name: so it is what they may see and still can answer. Only ids and a number, nothing of what it says.
	const { ids, count } = await asPerson(
		host(),
		person,
		async (own) => {
			const inbox = await own.get(RequestInbox, {});
			const { rows } = await inbox.actionablePage({ limit: PAGE }, own);
			return { ids: rows.map(({ request }): string => request), count: await inbox.count({}, own) };
		},
		ctx,
	);
	const isNew = before.get(person)?.some((id) => ids.includes(id) && !told.includes(id)) ?? false;
	before.set(person, ids);
	if (!isNew || epochNow() - triedAt < APART_MS) return;
	const failure = await deliver(parts, topic, say("waiting", count), ctx);
	const known = failure === "" ? [...new Set([...ids, ...told])].slice(0, TOLD_MAX) : told;
	await self.tx(async (tx) => {
		// Another topic, or none, was written meanwhile: that one begins anew.
		if ((await tx.get(phones, { person }))?.topic === topic)
			tx.update(phones, { person }, { told: known, failure, triedAt: epochNow() });
	}, ctx);
}

/** Sends `message` with a link to the Inbox, where Pi has a public address; answers why it didn't go out, `""`: it did. */
async function deliver({ sender, addresses }: Parts, topic: string, message: string, ctx: Own): Promise<string> {
	try {
		const { address: server, thing, token } = sender.value;
		const [best] = addresses.value;
		const base = best?.kind === "relay" ? best.base : best?.origin;
		const pi = await (await ctx.get(Things, {})).pi({}, ctx);
		const link = base === undefined ? {} : { click: `${base}/w/${pi}/-/~inbox?app=${CodingApp}` };
		const asText = (value: Uint8Array) => new TextDecoder().decode(value);
		const isOpen = thing === "" || token === "";
		const secret = isOpen ? "" : await withSecret(await ctx.get(Secrets, {}), { thing, token }, asText, ctx);
		return await send({ server, token: secret }, { topic, message, ...link });
	} catch (error) {
		ctx.abortSignal?.throwIfAborted();
		reportError("souliane.phone: a message could not be sent", error, ctx);
		return say("broken");
	}
}
