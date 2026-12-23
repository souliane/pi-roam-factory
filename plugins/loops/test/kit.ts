// A list of loops on a real server with the scripted model, for the server tests.
import { type Ctx, type PiRoamPrincipal, type Reference, until, Workspace } from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { within } from "@earendil-works/pi-roam/v1/testing";
import { opened, PiWorld, type Step } from "../../shared/test/pi-world.ts";
import { type Loop, type LoopId, type LoopsId, LoopsKind, type NewLoop } from "../contract.ts";

export { resultsOf, type Step, textOf } from "../../shared/test/pi-world.ts";

export const DAILY = { kind: "days", days: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"], at: "07:00" } as const;

/** One loop in its list. */
export type At = { readonly list: LoopsId; readonly loop: LoopId };

type Held = Reference<typeof LoopsKind.contract>;

/** A server with lists of loops right in Pi. */
export class World extends PiWorld {
	static async open(): Promise<World> {
		return new World(await opened());
	}

	/** A new list, with `loops` in it. */
	list(loops: readonly NewLoop[] = [], name = "Loops"): Promise<LoopsId> {
		return this.as(async (ctx) => {
			const pi = await ctx.get(Workspace, { workspace: this.pi });
			await until(pi.state, () => pi.makeThing !== undefined, within("Make in Pi", ctx));
			const made = await pi.makeThing!({ kind: LoopsKind.name, name, input: { loops: [...loops] } }, ctx);
			return made.thing as LoopsId;
		});
	}

	/** Runs `fn` with the list as the person holds it. */
	with<T>(list: LoopsId, fn: (held: Held, ctx: Ctx<PiRoamPrincipal>) => Promise<T>): Promise<T> {
		return this.as(async (ctx) => fn(await ctx.get(LoopsKind.contract, { workspace: this.pi, thing: list }), ctx));
	}

	/** A list with one loop whose sessions take `steps`. */
	async loop(steps: readonly Step[], change: Partial<NewLoop> = {}): Promise<At & { readonly model: ModelChoice }> {
		const model = await this.model(steps);
		const list = await this.list();
		const loop = await this.with(list, async (held, ctx) => {
			const when = { ...DAILY, days: [...DAILY.days], zone: "UTC" };
			const made = { name: "Press review", when, instruction: "Read the news.", model, ...change };
			return (await held.addLoop!(made, ctx)).loop;
		});
		return { list, loop, model };
	}

	/** The loop once `done` passes. */
	seen({ list, loop }: At, what: string, done: (loop: Loop) => boolean): Promise<Loop> {
		const one = (loops: readonly Loop[]) => loops.find((each) => each.loop === loop);
		return this.with(list, async (held, ctx) => {
			const passes = (loops: readonly Loop[]) => {
				const row = one(loops);
				return row !== undefined && done(row);
			};
			return one(await until(held.loops!, passes, within(what, ctx)))!;
		});
	}

	/** Runs the loop now and waits for the run's end. */
	async ran(at: At): Promise<Loop> {
		const before = (await this.seen(at, "the loop", () => true)).lastRunAt ?? 0;
		await this.with(at.list, (held, ctx) => held.runLoop!({ loop: at.loop }, ctx));
		return this.seen(at, "the end of a run", ({ running, lastRunAt }) => !running && (lastRunAt ?? 0) > before);
	}
}
