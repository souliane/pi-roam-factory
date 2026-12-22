// What the server tests share: a real server with real session workers and the scripted model, a factory on this device
// with an engine a test plays (`played-answers.ts`), and what a person sees and does there.
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	idOf,
	type JsonObject,
	type PiRoamPrincipal,
	type Reference,
	Request,
	RequestInbox,
	RolePlaces,
	type SessionId,
	sessionOf,
	ThingsList,
	type TypedPath,
	until,
	uuidv7,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { type MachineId, ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import type { Location, ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import type { MentionPart } from "@earendil-works/pi-roam/v1/mentions";
import { makeWorkspace, OneThing, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, AgentKind, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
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
import type { ConversationView, EntryRecord } from "@earendil-works/pi-roam/v1/web";
import { type FactoryId, FactoryKind } from "../contract.ts";
import type { Ask, Item, Start } from "../engine/shapes.ts";
import type { Engine } from "../engine-call.ts";
import { OwnLoopStore } from "../own-loop-store.server.ts";
import { placedWhen } from "../own-loop-times.ts";
import type { NewOwnLoop, OwnLoopId } from "../own-loops.ts";
import { NEW_IN_ITEMS } from "../tables.ts";
import { type Asked, NOTHING, PlayedAnswers, type Say } from "./played-answers.ts";
import { play, playedEnginePlugin } from "./played-engine.ts";
import { FACTORY, INBOX } from "./plugins.ts";

/** The repository of every test. */
export const SHOP = "acme/shop";

/** One step of a session's model: a call of a tool, or the words that end its run. */
export type Step = { readonly tool: string; readonly input: JsonObject } | string;

/** A server with one factory on it. */
export class World {
	server: TestServer;
	readonly owner: PagePerson;
	readonly pi: WorkspaceId;
	readonly machine: MachineId;
	/** The folder with the clones. */
	readonly clones: string;
	/** The engine that says what the test wrote down. */
	readonly engine = new PlayedAnswers();

	private constructor(server: TestServer, person: PagePerson, pi: WorkspaceId, machine: MachineId, root: string) {
		this.server = server;
		this.owner = person;
		this.pi = pi;
		this.machine = machine;
		this.clones = join(root, "clones");
		mkdirSync(this.clones, { recursive: true });
		this.play(this.engine);
	}

	static async open(): Promise<World> {
		const root = mkdtempSync(join(tmpdir(), "factory-test-"));
		const server = await testServer(
			{ plugins: [FACTORY, INBOX, playedEnginePlugin(root), TEST_MODEL_PROVIDER] },
			context,
		);
		const person = await owner(server, context);
		const found = await server.host.root(async (ctx) => {
			const pi = await (await ctx.get(Things, {})).pi({}, ctx);
			const device = await ctx.get(OneThing, { kind: ThisDevice.name });
			const machine = await until(device.thing, (thing) => thing !== "", within("this device", ctx));
			return { pi, machine: machine as MachineId };
		}, context);
		return new World(server, person, found.pi, found.machine, root);
	}

	async close(): Promise<void> {
		this.engine.end();
		await this.server.close(context);
		rmSync(join(this.clones, ".."), { recursive: true, force: true });
	}

	async restart(): Promise<void> {
		this.server = await this.server.restart(context);
	}

	/** Puts `engine` in the place of the shipped one. */
	play(engine: Engine): void {
		play(engine);
	}

	/** The engine's answers from now on, in turn; the last one repeats. */
	says(...answers: readonly Say[]): void {
		this.engine.says(...answers);
	}

	/** Every tick the engine was asked for so far. */
	asked(): readonly Asked[] {
		return this.engine.asked;
	}

	/** A model that takes `steps` in each session, one per request (the last one repeats). */
	async model(steps: readonly Step[]): Promise<ModelChoice> {
		const script = steps.map((step) => (typeof step === "string" ? step : callAnswer(step.tool, step.input)));
		const provider = await testModelProvider(this.server, { workspace: this.pi, by: this.owner, script }, context);
		return { provider, model: ids.model("faux-1"), thinking: "off" };
	}

	/** A factory in Pi with `repositories`, its sessions' model taking `steps`. */
	async factory(steps: readonly Step[], repositories: readonly string[] = [SHOP]): Promise<FactoryId> {
		const model = await this.model(steps);
		return this.as(async (ctx) => {
			const pi = await ctx.get(Workspace, { workspace: this.pi });
			await until(pi.state, () => pi.makeThing !== undefined, within("Make in Pi", ctx));
			const location = { machine: this.machine, folder: this.clones as TypedPath };
			const made = await pi.makeThing!({ kind: FactoryKind.name, name: "Factory", input: { location } }, ctx);
			const factory = made.thing as FactoryId;
			const held = await this.hold(factory, ctx);
			await held.changeSettings!({ model }, ctx);
			for (const repository of repositories) await held.addRepository!({ repository }, ctx);
			return factory;
		});
	}

	hold(factory: FactoryId, ctx: Ctx<PiRoamPrincipal>): Promise<Reference<typeof FactoryKind.contract>> {
		return ctx.get(FactoryKind.contract, { workspace: this.pi, thing: factory });
	}

	/** Runs `fn` with the factory as the person holds it. */
	with<T>(
		factory: FactoryId,
		fn: (held: Reference<typeof FactoryKind.contract>, ctx: Ctx<PiRoamPrincipal>) => Promise<T>,
	): Promise<T> {
		return this.as(async (ctx) => fn(await this.hold(factory, ctx), ctx));
	}

	/** Runs `fn` as the person at the Pi, over a link of their own. */
	/** A loop of one's own, put into the store: a person can't make one in this version. */
	async addOwnLoop(
		{ factory, workspace = this.pi }: { readonly factory: FactoryId; readonly workspace?: WorkspaceId },
		{ when, location, model = null, on = false, ...given }: NewOwnLoop,
	): Promise<OwnLoopId> {
		const placed = location === undefined ? {} : { location: location as Location };
		const loop = {
			factory,
			workspace,
			person: this.owner.person,
			when: placedWhen(when),
			model,
			on,
			...given,
			...placed,
		};
		return this.server.host.root(
			async (ctx) => (await (await ctx.get(OwnLoopStore, {})).add(loop, ctx)).loop,
			context,
		);
	}

	async as<T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>, who: PiRoamPrincipal = this.owner): Promise<T> {
		return (await this.server.client(who, context)).root(fn, context);
	}

	/** The Board's lines once `done` passes. */
	board(
		factory: FactoryId,
		what: string,
		done: (lines: readonly BoardLine[]) => boolean,
	): Promise<readonly BoardLine[]> {
		return this.with(factory, async (held, ctx) => {
			const { rows } = await until(held.board!, (list) => done(list.rows), within(what, ctx));
			return rows;
		});
	}

	/** How `loop` goes in `repository` once `done` passes. */
	run(factory: FactoryId, loop: string, what: string, done: (run: Run) => boolean, repository = SHOP): Promise<Run> {
		const one = (runs: readonly Run[]) => runs.find((row) => row.loop === loop && row.repository === repository);
		return this.with(factory, async (held, ctx) => {
			const runs = await until(
				held.runs!,
				(now) => {
					const row = one(now);
					return row !== undefined && done(row);
				},
				within(what, ctx),
			);
			return one(runs)!;
		});
	}

	/** Runs `loop` now and waits for its end. */
	async ran(factory: FactoryId, loop: string): Promise<Run> {
		const before = (await this.run(factory, loop, "the loop", () => true)).lastRunAt ?? 0;
		await this.with(factory, (held, ctx) => held.runNow!({ loop }, ctx));
		return this.run(
			factory,
			loop,
			`a run of ${loop}`,
			({ running, lastRunAt }) => !running && (lastRunAt ?? 0) > before,
		);
	}

	/** Switches one loop on, and every other one off. */
	only(factory: FactoryId, loop: string): Promise<unknown> {
		return this.with(factory, async (held, ctx) => {
			await held.choosePreset!({ preset: "off" }, ctx);
			return held.switchLoop!({ loop, on: true }, ctx);
		});
	}

	/** What the engine was told about its sessions, once it heard of `count` of them. */
	async told(count: number): Promise<readonly unknown[]> {
		while (true) {
			const runs = this.asked()
				.filter(({ at }) => at === "end")
				.flatMap(({ input }) => input.runs);
			if (runs.length >= count) return runs;
			await pause(50);
		}
	}

	/** What the engine was told about its questions, once it heard of `count` answers. */
	async picked(count: number): Promise<readonly unknown[]> {
		while (true) {
			const answers = this.asked()
				.filter(({ at }) => at === "end")
				.flatMap(({ input }) => input.answers);
			if (answers.length >= count) return answers;
			await pause(50);
		}
	}

	/** The questions the person may answer, once there are `count`. */
	cards(count: number) {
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
		});
	}

	/** Answers card `request`; `undefined` declines it. */
	settle(request: string, choice: string | undefined): Promise<unknown> {
		return this.as(async (ctx) => {
			const card = await ctx.get(Request, { request: request as never });
			return choice === undefined ? card.decline!({}, ctx) : card.answer!({ answer: { choice } }, ctx);
		});
	}

	/** An ordinary session of the person's own, on `model`. */
	session(model: ModelChoice): Promise<SessionId> {
		return this.server.host.root(async (ctx) => {
			const by = { kind: "person", person: this.owner.person } as const;
			const location = {
				kind: "folder",
				location: { machine: this.machine, folder: this.clones as TypedPath },
			} as const;
			const made = { workspace: this.pi, name: "Errands", input: { model, location }, by };
			return sessionOf((await makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, made, ctx)).workspace);
		}, context);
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
		while ((await this.stateOf(session)) !== state) await pause(100);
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

type Contract = Reference<typeof FactoryKind.contract>;
export type BoardLine = NonNullable<Contract["board"]>["value"]["rows"][number];
export type Run = NonNullable<Contract["runs"]>["value"][number];

/** An answer with no work. */
export const nothing = NOTHING;

/** An issue as the engine lists it. */
export function issue(change: Partial<Item> = {}): Item {
	return {
		key: `${SHOP}#7`,
		kind: "issue",
		number: 7,
		title: "Add a gift card",
		url: `https://github.com/${SHOP}/issues/7`,
		state: "building",
		head: null,
		branch: "factory/7-add-a-gift-card",
		tries: 1,
		rounds: 0,
		shown: null,
		weakened: [],
		secret: null,
		told: null,
		...NEW_IN_ITEMS,
		leftovers: null,
		since: "2026-12-22T10:00:00Z",
		note: "An agent is building it.",
		...change,
	};
}

/** The engine's start of a session for `item`. */
export function start(item: Item, change: Partial<Start> & Pick<Start, "folder">): Start {
	return {
		type: "start",
		key: item.key,
		task: "code",
		title: `Build #${item.number}: ${item.title}`,
		facts: { number: item.number, title: item.title },
		branch: item.branch,
		head: null,
		env: {},
		...change,
	};
}

/** The engine's question about `item`. */
export function ask(item: Item, change: Partial<Ask> = {}): Ask {
	return {
		type: "ask",
		key: item.key,
		card: "outsider",
		text: `Start work on #${item.number} by zoe?`,
		choices: ["Start work", "Leave it"],
		links: [{ label: `#${item.number}`, url: item.url ?? "https://github.com" }],
		...change,
	};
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
