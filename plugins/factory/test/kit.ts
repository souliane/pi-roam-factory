// What the server tests share: a real server with real session workers and the scripted model, a factory on this device
// with an engine a test plays (`played-answers.ts`), and what a person sees and does there.
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import {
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
} from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { within } from "@earendil-works/pi-roam/v1/testing";
import { type Opened, opened, PiWorld, type Step } from "../../shared/test/pi-world.ts";
import { type FactoryId, FactoryKind } from "../contract.ts";
import type { Ask, Item, Start } from "../engine/shapes.ts";
import type { Engine } from "../engine-call.ts";
import { NEW_IN_ITEMS, NOT_CHECKED } from "../tables.ts";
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
		setupFails: null,
		told: null,
		...NEW_IN_ITEMS,
		...NOT_CHECKED,
		isByOutsider: false,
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

export { resultsOf, type Step, textOf } from "../../shared/test/pi-world.ts";
