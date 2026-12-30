// What the server tests of every plugin here share: a real server with real session workers and a scripted model, and what
// a person sees and does there.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after } from "node:test";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	idOf,
	type JsonObject,
	type PiRoamPrincipal,
	Request,
	RequestInbox,
	RolePlaces,
	type SessionId,
	ThingsList,
	until,
	uuidv7,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { ContextToolsKind } from "@earendil-works/pi-roam/v1/context";
import { type MachineId, ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { CodemodeKind, type ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import type { MentionPart } from "@earendil-works/pi-roam/v1/mentions";
import { OneThing, Things } from "@earendil-works/pi-roam/v1/server";
import {
	AgentConversation,
	AgentKind,
	SessionDefaultsKind,
	SessionWorkspace,
} from "@earendil-works/pi-roam/v1/sessions";
import {
	callAnswer,
	ids,
	owner,
	type PagePerson,
	TEST_MODEL_PROVIDER,
	type TestServer,
	testModelProvider,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { CodingToolsKind } from "@earendil-works/pi-roam/v1/tools";
import type { ConversationView, EntryRecord } from "@earendil-works/pi-roam/v1/web";
import { comes } from "./comes.ts";
import { REPOSITORY } from "./repository.ts";

/** One step of a session's model: a call of a tool, or the words that end its run. */
export type Step = { readonly tool: string; readonly input: JsonObject } | string;

/** What every test opens first. */
export type Opened = {
	readonly server: TestServer;
	readonly owner: PagePerson;
	readonly pi: WorkspaceId;
	readonly machine: MachineId;
	/** A folder of the test's own. */
	readonly root: string;
};

/** The servers of a test file, those that are still starting, too. */
const started = new Set<Promise<TestServer>>();

function noted(server: Promise<TestServer>): Promise<TestServer> {
	started.add(server);
	return server;
}

// A server left open keeps the file's process for ever. So all are closed at the end of the file, whatever became of a
// test and of its own hooks: a check that fails before it closes, or a time limit while a server starts.
after(async () => {
	for (const server of started) await (await server.catch(() => undefined))?.close(context).catch(() => undefined);
});

/** A server with this repository's plugins, those in `more(root)`, and one person: its owner. */
export async function opened(more: (root: string) => readonly string[] = () => []): Promise<Opened> {
	const root = mkdtempSync(join(tmpdir(), "plugins-test-"));
	const server = await noted(testServer({ plugins: [REPOSITORY, ...more(root), TEST_MODEL_PROVIDER] }, context));
	const person = await owner(server, context);
	const found = await server.host.root(async (ctx) => {
		const pi = await (await ctx.get(Things, {})).pi({}, ctx);
		const device = await ctx.get(OneThing, { kind: ThisDevice.name });
		const machine = await until(device.thing, (thing) => thing !== "", within("this device", ctx));
		// A new Pi makes these a moment after it answers. A closed place made before that gets them half a minute later only.
		for (const { name } of [CodingToolsKind, CodemodeKind, ContextToolsKind, SessionDefaultsKind]) {
			const { list } = await ctx.get(ThingsList, { workspace: pi, kind: name, from: "" });
			await until(list, ({ rows }) => rows.length > 0, within(`Pi's own ${name}`, ctx));
		}
		return { pi, machine: machine as MachineId };
	}, context);
	return { server, owner: person, root, ...found };
}

/** An open server, as its owner uses it. */
export class PiWorld {
	server: TestServer;
	readonly owner: PagePerson;
	readonly pi: WorkspaceId;
	readonly machine: MachineId;
	readonly root: string;

	constructor({ server, owner: person, pi, machine, root }: Opened) {
		this.server = server;
		this.owner = person;
		this.pi = pi;
		this.machine = machine;
		this.root = root;
	}

	async close(): Promise<void> {
		await this.server.close(context);
		rmSync(this.root, { recursive: true, force: true });
	}

	async restart(): Promise<void> {
		this.server = await noted(this.server.restart(context));
	}

	/** A model that takes `steps` in each session, one per request (the last one repeats). */
	async model(steps: readonly Step[]): Promise<ModelChoice> {
		const script = steps.map((step) => (typeof step === "string" ? step : callAnswer(step.tool, step.input)));
		const provider = await testModelProvider(this.server, { workspace: this.pi, by: this.owner, script }, context);
		return { provider, model: ids.model("faux-1"), thinking: "off" };
	}

	/** Runs `fn` as the person at the Pi, over a link of their own. */
	async as<T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>, who: PiRoamPrincipal = this.owner): Promise<T> {
		return (await this.server.client(who, context)).root(fn, context);
	}

	/** The questions the person, or `who`, may answer, once there are `count`. */
	cards(count: number, who: PiRoamPrincipal = this.owner) {
		return this.as(async (ctx) => {
			const inbox = await ctx.get(RequestInbox, {});
			const watching = await inbox.revision.watch(ctx);
			try {
				while (true) {
					const revision = inbox.revision.value;
					const { rows } = await inbox.actionablePage({ limit: 10 }, ctx);
					if (rows.length === count) return rows;
					await until(inbox.revision, (now) => now !== revision, within(`${count} open cards`, ctx));
				}
			} finally {
				await watching.stop();
			}
		}, who);
	}

	/** Those they may answer just now. */
	cardsNow(who: PiRoamPrincipal = this.owner) {
		return this.as(
			async (ctx) => (await (await ctx.get(RequestInbox, {})).actionablePage({ limit: 10 }, ctx)).rows,
			who,
		);
	}

	/** Answers card `request`; `undefined` declines it. */
	settle(request: string, choice: string | undefined): Promise<unknown> {
		return this.as(async (ctx) => {
			const card = await ctx.get(Request, { request: request as never });
			return choice === undefined ? card.decline!({}, ctx) : card.answer!({ answer: { choice } }, ctx);
		});
	}

	/** Sends the person's message `text` to `session`'s agent. */
	say(session: SessionId, text: string, ...mentions: readonly MentionPart[]): Promise<unknown> {
		return this.as(async (ctx) => {
			const feed = await this.#feed(session, ctx);
			return withTicks(feed, "send")!.submit(
				{ parts: [text, ...mentions], whenBusy: "steer", requestId: uuidv7() },
				ctx,
			);
		});
	}

	/** What is left of `session`. */
	async stateOf(session: SessionId): Promise<"live" | "archived" | "gone"> {
		const [line] = await this.server.host.root(
			async (ctx) => (await ctx.get(Things, {})).archivedOf({ workspaces: [session] }, ctx),
			context,
		);
		if (line === undefined) return "gone";
		return line.archived ? "archived" : "live";
	}

	/** Waits until `session` is so. */
	async becomes(session: SessionId, state: "archived" | "gone"): Promise<void> {
		await comes(`a session that is ${state}`, async () => (await this.stateOf(session)) === state);
	}

	/** How many sessions there are. */
	sessions(): Promise<number> {
		return this.server.host.root(
			async (ctx) => {
				const places = await ctx.get(RolePlaces, {
					under: this.pi,
					kind: SessionWorkspace.name,
					containers: false,
					makes: "",
					activity: false,
				});
				return (await until(places.list, () => true, ctx)).rows.length;
			},
			context,
			{ principal: this.owner },
		);
	}

	/** `session`'s transcript once `done` passes on it. */
	transcript(session: SessionId, what: string, done: (entries: readonly EntryRecord[]) => boolean) {
		return this.as(async (ctx) => {
			const feed = await this.#feed(session, ctx);
			const entriesOf = (view: unknown) => (view as ConversationView | null)?.entries ?? [];
			return entriesOf(await until(feed.view!, (view) => done(entriesOf(view)), within(what, ctx)));
		});
	}

	/** `session`'s main conversation, as the caller of `ctx` holds it. */
	async #feed(session: SessionId, ctx: Ctx<PiRoamPrincipal>) {
		const things = await ctx.get(ThingsList, { workspace: session, kind: AgentKind.name, from: "" });
		const [row] = (await until(things.list, (list) => list.rows.length > 0, within("the agent's row", ctx))).rows;
		const agent = await ctx.get(AgentKind.contract, { workspace: session, thing: idOf(AgentKind, row!)! });
		const main = (await until(agent.main, (key) => key !== null, within("the main conversation", ctx)))!;
		return ctx.get(AgentConversation, { session, conversation: main });
	}
}

/** The text of `entry`'s message. */
export function textOf(entry: EntryRecord | undefined): string {
	const content = entry?.model?.[0]?.content;
	if (content === undefined || typeof content === "string") return content ?? "";
	return content.map((part) => (part.type === "text" ? part.text : "")).join("");
}

/** The text of every tool result of a transcript. */
export function resultsOf(entries: readonly EntryRecord[]): string[] {
	return entries.filter(({ kind }) => kind === "pi.tool-result").map(textOf);
}
