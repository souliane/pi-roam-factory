// What the server tests share: a real server with real session workers and the scripted model, a factory on this device
// with an engine a test plays (`played-answers.ts`), and what a person sees and does there.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach } from "node:test";
import { setTimeout as pause } from "node:timers/promises";
import {
	ArchivedList,
	ArchivedPlace,
	type Ctx,
	BACKGROUND_CONTEXT as context,
	type PiRoamPrincipal,
	type Reference,
	type SessionId,
	sessionOf,
	type TypedPath,
	until,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import type { MentionPart } from "@earendil-works/pi-roam/v1/mentions";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionPresence, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { within } from "@earendil-works/pi-roam/v1/testing";
import type { EntryRecord } from "@earendil-works/pi-roam/v1/web";
import { comes } from "../../shared/test/comes.ts";
import { type Opened, opened, PiWorld, resultsOf, type Step } from "../../shared/test/pi-world.ts";
import { type FactoryId, FactoryKind } from "../contract.ts";
import type { Ask, Item, Start } from "../engine/shapes.ts";
import type { Engine } from "../engine-call.ts";
import { SINCE_THE_FIRST } from "../item-tables.ts";
import { type Asked, NOTHING, PlayedAnswers, type Say } from "./played-answers.ts";
import { play, playedEnginePlugin } from "./played-engine.ts";

/** The repository of every test. */
export const SHOP = "acme/shop";

/** A server with one factory on it. */
export class World extends PiWorld {
	/** Where the factory lives that a test works with. */
	home: WorkspaceId;
	/** The folder with the clones. */
	readonly clones: string;
	/** The engine that says what the test wrote down. */
	readonly engine = new PlayedAnswers();
	readonly #clock = Date.now;

	private constructor(found: Opened) {
		super(found);
		this.clones = join(found.root, "clones");
		this.home = found.pi;
		mkdirSync(this.clones, { recursive: true });
		this.play(this.engine);
	}

	static async open(): Promise<World> {
		return new World(await opened((root) => [playedEnginePlugin(root)]));
	}

	override async close(): Promise<void> {
		this.engine.end();
		await super.close();
		Date.now = this.#clock;
	}

	/** Lets `ms` pass at once, as far as the server's clock goes: it runs in the test's process. */
	pass(ms: number): void {
		const before = Date.now;
		Date.now = () => before() + ms;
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
		return ctx.get(FactoryKind.contract, { workspace: this.home, thing: factory });
	}

	/** Runs `fn` with the factory as the person holds it. */
	with<T>(
		factory: FactoryId,
		fn: (held: Reference<typeof FactoryKind.contract>, ctx: Ctx<PiRoamPrincipal>) => Promise<T>,
	): Promise<T> {
		return this.as(async (ctx) => fn(await this.hold(factory, ctx), ctx));
	}

	/** Waits until the check has said whether the factory's first repository is public: until then it counts as that. */
	knows(factory: FactoryId, isPublic: boolean): Promise<unknown> {
		return this.with(factory, (held, ctx) =>
			until(held.repositories!, ([row]) => row?.public === isPublic, within("what the check says", ctx)),
		);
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
	told(count: number): Promise<readonly unknown[]> {
		return comes(`${count} ends told to the engine`, () => {
			const runs = this.asked()
				.filter(({ at }) => at === "end")
				.flatMap(({ input }) => input.runs);
			return runs.length >= count && runs;
		});
	}

	/** What the engine was told about its questions, once it heard of `count` answers. */
	picked(count: number): Promise<readonly unknown[]> {
		return comes(`${count} answers told to the engine`, () => {
			const answers = this.asked()
				.filter(({ at }) => at === "end")
				.flatMap(({ input }) => input.answers);
			return answers.length >= count && answers;
		});
	}

	/** The engine hears the end of a session on `item`, whose `calls` answered this. */
	async handedIn(factory: FactoryId, item: Item, begin: Start, calls = 2) {
		this.says(
			{ answer: { ...nothing, items: [item], actions: [begin] } },
			{ answer: { ...nothing, items: [{ ...item, state: "proposed" }] } },
		);
		await this.only(factory, begin.task === "ship" ? "ship" : "code");
		const [run] = (await this.told(1)) as { report: unknown }[];
		const lines = await this.board(factory, "its line", (rows) => rows.some((row) => row.building !== null));
		const session = lines.find((row) => row.building !== null)!.building!;
		const entries = await this.transcript(session, `${calls} calls`, (now) => resultsOf(now).length === calls);
		return { report: run!.report, said: resultsOf(entries) };
	}

	/** Brings `session` back where it has left the lists, as a press on it in Pi's archive does. */
	async restore(session: SessionId): Promise<void> {
		if ((await this.stateOf(session)) !== "archived") return;
		await this.as(async (ctx) => {
			const { parent } = await ctx.get(ArchivedPlace, { workspace: session });
			const place = await ctx.get(Workspace, { workspace: await until(parent, (now) => now !== "", ctx) });
			await until(place.state, () => withTicks(place, "move") !== undefined, within("Move", ctx));
			await withTicks(place, "move")!.archiveWorkspace({ workspace: session, archived: false }, ctx);
		});
	}

	/** Has the person open `session`, as its page does, until they leave. */
	async enter(session: SessionId): Promise<() => Promise<unknown>> {
		const inside = Promise.withResolvers<void>();
		const left = Promise.withResolvers<void>();
		const visit = this.as(async (ctx) => {
			const { count } = await ctx.get(SessionPresence, { session });
			await until(count, (now) => now === 1, within("being in it", ctx));
			inside.resolve();
			await left.promise;
		});
		await Promise.race([inside.promise, visit]);
		return () => {
			left.resolve();
			return visit;
		};
	}

	// A session whose agent is done has left the lists: to say something there, or to read it, a person brings it back.
	override say(session: SessionId, text: string, ...mentions: readonly MentionPart[]): Promise<unknown> {
		return this.#in(session, () => super.say(session, text, ...mentions));
	}

	override transcript(session: SessionId, what: string, done: (entries: readonly EntryRecord[]) => boolean) {
		return this.#in(session, () => this.#whileListed(session, super.transcript(session, what, done)));
	}

	/** What `reading` finds. Of a session that leaves the lists just then nothing comes any more, and no error either. */
	async #whileListed<T>(session: SessionId, reading: Promise<T>): Promise<T> {
		const over = new AbortController();
		const left = async (): Promise<never> => {
			while ((await this.stateOf(session)) !== "archived") await pause(250, undefined, { signal: over.signal });
			throw new Error("It left the lists while it was read.");
		};
		try {
			return await Promise.race([reading, left()]);
		} finally {
			over.abort();
		}
	}

	/** Does `act` in `session`, and once more where it left the lists just then. */
	async #in<T>(session: SessionId, act: () => Promise<T>): Promise<T> {
		await this.restore(session);
		try {
			return await act();
		} catch (error) {
			if ((await this.stateOf(session)) !== "archived") throw error;
			await this.restore(session);
			return act();
		}
	}

	/** How many sessions were made, in the lists or out of them. */
	async made(): Promise<number> {
		const gone = await this.as(async (ctx) => {
			const { list } = await ctx.get(ArchivedList, { workspace: this.pi, screen: "made" });
			const { rows } = await until(list, () => true, ctx);
			return rows.filter(({ kind }) => kind === SessionWorkspace.name).length;
		});
		return gone + (await this.sessions());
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
}

/** Opens a world before each test and hands it to `use`. After it, holds that the server had no errors and closes it. */
export function worldForEach(use: (world: World) => void): void {
	let world: World | undefined;
	beforeEach(async () => {
		world = await World.open();
		use(world);
	});
	afterEach(async () => {
		assert.deepEqual(world?.server.errors, []);
		await world?.close();
	});
}

type Contract = Reference<typeof FactoryKind.contract>;
export type BoardLine = NonNullable<Contract["board"]>["value"]["rows"][number];
export type Run = NonNullable<Contract["runs"]>["value"][number];

/** An answer with no work. */
export const nothing = NOTHING;

/** Issues as the engine lists them, each with a branch of its own. */
export function issues(...numbers: readonly number[]): Item[] {
	return numbers.map((number) => issue({ key: `${SHOP}#${number}`, number, branch: `factory/${number}-a-wish` }));
}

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
		...SINCE_THE_FIRST,
		isByOutsider: false,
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
		facts: { number: item.number, title: item.title, outsider: item.isByOutsider },
		branch: item.branch,
		head: null,
		env: {},
		...change,
	};
}

/** A start whose agent asks a person at once, as in a last try: any other asks another agent first. */
export function startThatAsks(item: Item, change: Parameters<typeof start>[1]): Start {
	const begin = start(item, change);
	return { ...begin, facts: { ...begin.facts, last_try: true } };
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

export { resultsOf, type Step, textOf } from "../../shared/test/pi-world.ts";
