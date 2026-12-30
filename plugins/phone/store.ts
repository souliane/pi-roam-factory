// The plugin's store: the ntfy server, each person's topic, who is at a page, and the routine that tells the phone of
// somebody who is away what waits for them. It checks no caller: what is over it does (`server.ts`).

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
	Request,
	type RequestId,
	RequestInbox,
	type RowOf,
	reportError,
	type Static,
	type StoreSelf,
	sleep,
	str,
	ThingId,
} from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { People, PublicAddresses, ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { Secrets, withSecret } from "@earendil-works/pi-roam/v1/server/secrets";
import { LoopNews } from "../loops/contract.ts";
import { all } from "../shared/all.ts";
import { asPerson } from "../shared/as-person.ts";
import { INBOX } from "./contract.ts";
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
		/** The waiting things it was told of, or its person saw in the Inbox, the newest first: none is told again. */
		told: json(arr(str()), { version: 1 }),
		/** When a message was sent last, or tried; 0: never, or its person has been in Pi since one that went out. */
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
		/** A page of `person` is in use; `inbox`: it shows the Inbox. */
		here: method(obj({ person: PersonId, inbox: bool() })),
	},
});

/** What just came waits for the next look: what goes away by itself or is answered at once is never told. */
const LOOK_MS = 20_000;

/** So long after the last word of their pages a person has left Pi. */
const LEFT_MS = 10 * 60_000;

/** One message for each absence; only so long after it one more, for something new. */
const AGAIN_MS = 12 * 60 * 60_000;

/** Between two tries of a message that didn't go out. */
const APART_MS = 10 * 60_000;

/** So many things are remembered as told, the newest first. */
const TOLD_MAX = 1000;
/** As many as a page of the Inbox takes. */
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
				const failure = await asServer((own) => deliver(parts, topic, say("testing"), own), ctx);
				await self.tx(async (tx) => {
					const now = await tx.get(phones, { person });
					// The newest word on it, unless another topic was written meanwhile.
					if (now?.topic !== topic) return;
					// The message that failed was none: once a test goes through, what waits is told as after any absence.
					const isMended = failure === "" && now.failure !== "";
					tx.update(phones, { person }, { failure, ...(isMended && { triedAt: NO_TIME }) });
				}, ctx);
				return failure;
			},
			here: (args, ctx) => isHere(parts, args, ctx),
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
		pages: presence(),
		asks: new Map<string, boolean>(),
		host: () => runtime.value.host,
		asServer: <T>(fn: (ctx: Own) => Promise<T>, ctx: Context) => runtime.value.host.root(fn, ctx),
	};
}

/** When each person's pages spoke last, in memory only: nobody else may read when somebody was there. */
function presence() {
	// After a start nobody has been seen yet. That is no absence: it counts from the start.
	const startedAt = epochNow();
	const seenAt = new Map<PersonId, number>();
	return {
		see: (person: PersonId) => void seenAt.set(person, epochNow()),
		awayFor: (person: PersonId) => epochNow() - (seenAt.get(person) ?? startedAt),
	};
}

/** Keeps in `asks` whether a loop's card asks something: each card is read once. */
async function readCard(asks: Map<string, boolean>, request: RequestId, own: Own): Promise<void> {
	if (asks.has(request)) return;
	const card = await (await own.get(Request, { request })).read?.({}, own);
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: Pi Roam brought it to the shape of `LoopNews`.
	asks.set(request, (card?.input as Static<typeof LoopNews.input> | undefined)?.asks !== false);
}

/** `told` with `ids`, the newest first. */
const withTold = (told: readonly string[], ids: readonly string[]) =>
	[...new Set([...ids, ...told])].slice(0, TOLD_MAX);

/** They are in Pi: the message of the absence before is done with, and what they see in the Inbox is as good as told. */
async function isHere(
	parts: Parts,
	{ person, inbox }: { readonly person: PersonId; readonly inbox: boolean },
	ctx: Context,
): Promise<null> {
	const { self, phones, pages } = parts;
	pages.see(person);
	const phone = await self.tx((tx) => tx.get(phones, { person }), ctx);
	if (phone === undefined || phone.topic === "") return null;
	const saw = inbox ? (await waitingFor(parts, person, ctx)).ids : [];
	await self.tx(async (tx) => {
		const now = await tx.get(phones, { person });
		if (now === undefined) return;
		// A message that didn't go out stays one to try. No time of anybody's being here is kept.
		const triedAt = now.failure === "" ? NO_TIME : now.triedAt;
		if (triedAt === now.triedAt && saw.every((id) => now.told.includes(id))) return;
		tx.update(phones, { person }, { triedAt, told: withTold(now.told, saw) });
	}, ctx);
	return null;
}

/** What waits for `person` in the Inbox, the newest first; `quiet`: a loop's news among it, which rings for nobody. */
function waitingFor({ host, asks }: Parts, person: PersonId, ctx: Context) {
	// In their own name: so it is what they may see and still can answer. Of what it says, only whether a loop's card asks.
	return asPerson(
		host(),
		person,
		async (own) => {
			const inbox = await own.get(RequestInbox, {});
			const ids: string[] = [];
			let after: RequestId | undefined;
			do {
				const page = await inbox.actionablePage({ limit: PAGE, ...(after && { after }) }, own);
				ids.push(...page.rows.map(({ request }): string => request));
				for (const { request, type } of page.rows) if (type === LoopNews.name) await readCard(asks, request, own);
				after = page.next;
			} while (after !== undefined);
			return { ids, quiet: ids.filter((id) => asks.get(id) === false) };
		},
		ctx,
	);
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

/** Tells `phone` what waits, if its person has left and something new waited at the look `before`, too. */
async function lookFor(parts: Parts, phone: Phone, before: Map<PersonId, readonly string[]>, ctx: Own): Promise<void> {
	const { self, phones, pages } = parts;
	const { person, topic, told, triedAt, failure } = phone;
	if (topic === "") return;
	if ((await (await ctx.get(People, {})).named({ person }, ctx)) === null)
		return self.tx(async (tx) => tx.delete(phones, { person }), ctx);
	const { ids, quiet } = await waitingFor(parts, person, ctx);
	const isNew =
		before.get(person)?.some((id) => ids.includes(id) && !quiet.includes(id) && !told.includes(id)) ?? false;
	before.set(person, ids);
	if (!isNew || pages.awayFor(person) < LEFT_MS) return;
	if (epochNow() - triedAt < (failure === "" ? AGAIN_MS : APART_MS)) return;
	const failed = await deliver(parts, topic, say("waiting", ids.length - quiet.length, quiet.length), ctx);
	await self.tx(async (tx) => {
		const now = await tx.get(phones, { person });
		// Another topic, or none, was written meanwhile: that one begins anew.
		if (now?.topic !== topic) return;
		const known = failed === "" ? withTold(now.told, ids) : now.told;
		tx.update(phones, { person }, { told: known, failure: failed, triedAt: epochNow() });
	}, ctx);
}

/** Sends `message` with a link to the Inbox, where Pi has a public address; answers why it didn't go out, `""`: it did. */
async function deliver({ sender, addresses }: Parts, topic: string, message: string, ctx: Own): Promise<string> {
	try {
		const { address: server, thing, token } = sender.value;
		const [best] = addresses.value;
		const base = best?.kind === "relay" ? best.base : best?.origin;
		const pi = await (await ctx.get(Things, {})).pi({}, ctx);
		const link = base === undefined ? {} : { click: `${base}/w/${pi}/-/${INBOX}?app=${CodingApp}` };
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
