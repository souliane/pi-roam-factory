// What the end-to-end tests share: a real server with real session workers and the test model, sessions whose model runs
// scripts, what a person sees in their Inbox, and what a session's transcript holds.
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	idOf,
	type PiRoamPrincipal,
	Request,
	RequestInbox,
	type SessionId,
	sessionOf,
	ThingsList,
	until,
	uuidv7,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { drawnInput } from "@earendil-works/pi-roam/v1/harness";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, AgentKind, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	callAnswer,
	ids,
	type PagePerson,
	type TestServer,
	testModelProvider,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import type { ConversationView, EntryRecord } from "@earendil-works/pi-roam/v1/web";
import { InboxAnswer, type InboxAnswerData } from "../contract.ts";

/** One step of a session's model: a script it runs, or the words that end its run. */
export type Step = { readonly script: string } | string;

/** The server and the person at it, read at each call: a restart makes another server. */
export type At = { readonly server: TestServer; readonly owner: PagePerson };

/** A session in Pi whose model takes `steps` in turn, one per request (the last one repeats). */
export async function sessionTaking({ server, owner }: At, steps: readonly Step[]): Promise<SessionId> {
	const home = await server.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
	const script = steps.map((step) =>
		typeof step === "string" ? step : callAnswer("codemode", { code: step.script }),
	);
	const provider = await testModelProvider(server, { workspace: home, by: owner, script }, context);
	const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
	return server.host.root(async (ctx) => {
		const by = { kind: "person", person: owner.person } as const;
		const spec = { workspace: home, name: "Errands", input: { model }, by };
		return sessionOf((await makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, spec, ctx)).workspace);
	}, context);
}

/** Sends the person's chat message `text` to `session`'s agent. */
export function say(at: At, session: SessionId, text: string): Promise<void> {
	return as(at, async (ctx) => {
		const feed = await mainOf(session, ctx);
		await withTicks(feed, "send")!.submit({ parts: [text], whenBusy: "steer", requestId: uuidv7() }, ctx);
	});
}

/** `session`'s transcript once `done` passes on its entries. */
export function transcript(
	at: At,
	session: SessionId,
	what: string,
	done: (entries: readonly EntryRecord[]) => boolean,
): Promise<readonly EntryRecord[]> {
	return as(at, async (ctx) => {
		const read = withTicks(await mainOf(session, ctx), "read")!;
		const entriesOf = (view: unknown) => (view as ConversationView | null)?.entries ?? [];
		return entriesOf(await until(read.view, (view) => done(entriesOf(view)), within(what, ctx)));
	});
}

/** The agent's final words `text` are in the transcript, `times` times. */
export function saidTimes(text: string, times = 1) {
	return (entries: readonly EntryRecord[]): boolean =>
		entries.filter((entry) => entry.kind === "pi.assistant" && textOf(entry) === text).length >= times;
}

/** What the settled questions told the agent, in the transcript's order: each input's data and who it is from. */
export function answersIn(entries: readonly EntryRecord[]) {
	return entries
		.filter((entry) => entry.kind === InboxAnswer.kind)
		.map((entry) => {
			const { author, data } = drawnInput(entry)!;
			return { author: author.kind, ...(data as InboxAnswerData) };
		});
}

/** The JSON value the last script of the transcript returned. */
export function lastReturned<T>(entries: readonly EntryRecord[]): T {
	const text = textOf(entries.filter((entry) => entry.kind === "pi.tool-result").at(-1)) ?? "";
	return JSON.parse(text.slice(text.indexOf("{"))) as T;
}

/** The text of every script result of the transcript. */
export function resultsIn(entries: readonly EntryRecord[]): string[] {
	return entries.filter((entry) => entry.kind === "pi.tool-result").map((entry) => textOf(entry) ?? "");
}

/** The text of `entry`'s message: its text parts, joined. */
export function textOf(entry: EntryRecord | undefined): string | undefined {
	const content = entry?.model?.[0]?.content;
	if (content === undefined || typeof content === "string") return content;
	return content.map((part) => (part.type === "text" ? part.text : "")).join("");
}

/** The questions the person may answer now, once there are `count`, oldest first. */
export function cards(at: At, count: number) {
	return as(at, async (ctx) => {
		const inbox = await ctx.get(RequestInbox, {});
		const watching = await inbox.revision.watch(ctx);
		try {
			while (true) {
				const revision = inbox.revision.value;
				const { rows } = await inbox.actionablePage({ limit: 10 }, ctx);
				if (rows.length === count) return rows.toReversed();
				await until(inbox.revision, (now) => now !== revision, within(`${count} open cards`, ctx));
			}
		} finally {
			await watching.stop();
		}
	});
}

/** Answers card `request` with `text`; `undefined` declines it. */
export function settleCard(at: At, request: string, text: string | undefined) {
	return as(at, async (ctx) => {
		const card = await ctx.get(Request, { request: request as never });
		if (text === undefined) await card.decline!({}, ctx);
		else await card.answer!({ answer: { text } }, ctx);
	});
}

/** Runs `fn` as the person at the Pi, over a link of their own. */
export async function as<T>({ server, owner }: At, fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>): Promise<T> {
	return (await server.client(owner, context)).root(fn, context);
}

/** `session`'s main conversation, as the caller of `ctx` holds it. */
async function mainOf(session: SessionId, ctx: Ctx<PiRoamPrincipal>) {
	const things = await ctx.get(ThingsList, { workspace: session, kind: AgentKind.name, from: "" });
	const [row] = (await until(things.list, (list) => list.rows.length > 0, within("the agent's row", ctx))).rows;
	const agent = await ctx.get(AgentKind.contract, { workspace: session, thing: idOf(AgentKind, row!)! });
	const main = (await until(agent.main, (key) => key !== null, within("the main conversation", ctx)))!;
	return ctx.get(AgentConversation, { session, conversation: main });
}
