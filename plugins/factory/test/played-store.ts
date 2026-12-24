// The store's rows and routine, played on a clock of their own, so that an hour or a day takes a moment. What runs when is
// asked of the very functions the store asks; a test says how long a look takes and what GitHub shows.

import { type EpochMs, epochOf, epochPlus, NO_TIME } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { FactoryKind, LOOPS } from "../contract.ts";
import type { Glance } from "../engine/glance.ts";
import type { GoesOn } from "../engine/next.ts";
import type { Loop } from "../engine/shapes.ts";
import { dueLoops, GLANCE_MS, Looks, loopKey, nextRun, withNews } from "../schedule.ts";
import type { LoopRunLine } from "../tables.ts";

export const SECOND = 1000;
export const MINUTE = 60 * SECOND;

/** How long a look takes, and how often the store looks at its clock when nothing wakes it. */
const LOOK_MS = 5 * SECOND;
const CLOCK_MS = 5 * SECOND;

export type Row = { -readonly [Field in keyof LoopRunLine]: LoopRunLine[Field] } & { loop: Loop };

export type World = {
	/** What a glance shows of every repository now. */
	readonly glance: () => Promise<ReadonlyMap<string, Glance>>;
	/** A look begins: what GitHub shows its loop just before, and what its end leaves to be done. */
	readonly look: (
		row: Row,
	) => Promise<{ readonly before: unknown; readonly goes: GoesOn; readonly endsUnseen?: boolean | undefined }>;
	/** GitHub says that little is left of its allowance. */
	readonly isLittle?: boolean;
};

export class PlayedStore {
	now: EpochMs = epochOf(Date.parse("2026-12-22T08:00:00Z"));
	readonly rows: Row[];
	readonly #world: World;
	readonly #shown = new Map<string, unknown>();
	readonly #looks = new Looks();
	/** What happens at a time of its own. */
	#later: { readonly at: EpochMs; readonly act: () => unknown }[] = [];
	#isWoken = true;
	#glancedAt: EpochMs = NO_TIME;
	#restingUntil: EpochMs = NO_TIME;

	/** A factory with every loop on in each of `repositories`. */
	constructor(repositories: readonly string[], world: World) {
		this.#world = world;
		const factory = ids.thing("t1", FactoryKind);
		this.rows = repositories.flatMap((repository) =>
			LOOPS.map((loop) => ({
				factory,
				name: repository,
				repository,
				loop,
				running: false,
				wanted: "" as const,
				nextRunAt: this.now,
				lastRunAt: NO_TIME,
				failures: 0,
				did: [],
				failure: null,
			})),
		);
	}

	in(ms: number, act: () => unknown): void {
		this.#later.push({ at: epochPlus(this.now, ms), act });
	}

	/** How long until the glance after next, so that what happens then has just been missed. */
	get justAfterAGlance(): number {
		return this.#glancedAt + GLANCE_MS + SECOND - this.now;
	}

	/** There is something to tell the engine: a session ended, or a card was answered. */
	tell(repository: string, loop: Loop): void {
		const row = this.rows.find((each) => each.repository === repository && each.loop === loop)!;
		if (row.wanted !== "hand") row.wanted = "told";
		this.#isWoken = true;
	}

	/** One second goes by. */
	async second(): Promise<void> {
		this.now = epochPlus(this.now, SECOND);
		const due = this.#later.filter(({ at }) => at <= this.now);
		this.#later = this.#later.filter(({ at }) => at > this.now);
		for (const { act } of due) await act();
		if (this.#glancedAt + GLANCE_MS <= this.now) await this.#watch();
		if (!(this.#isWoken || this.now % CLOCK_MS === 0)) return;
		this.#isWoken = false;
		const chosen = dueLoops(this.rows, this.now, this.#looks.spare(this.now));
		this.#looks.take(chosen.length, this.now);
		for (const { name, loop } of chosen)
			await this.#start(this.rows.find((row) => row.name === name && row.loop === loop)!);
	}

	async #watch(): Promise<void> {
		this.#glancedAt = this.now;
		if (this.#restingUntil > this.now) return;
		const seen = await this.#world.glance();
		if (this.#world.isLittle) this.#restingUntil = this.#looks.holdBack(this.now);
		for (const { name, loop } of withNews(this.rows, seen, this.#shown, this.now)) {
			this.rows.find((row) => row.name === name && row.loop === loop)!.nextRunAt = this.now;
			this.#isWoken = true;
		}
	}

	async #start(row: Row): Promise<void> {
		Object.assign(row, { running: true, wanted: "" });
		const { before, goes, endsUnseen } = await this.#world.look(row);
		this.#shown.set(loopKey(row), before);
		this.in(LOOK_MS, () => this.#finish(row, goes, endsUnseen));
	}

	#finish(row: Row, { loops, inMs }: GoesOn, endsUnseen: boolean | undefined): void {
		Object.assign(row, { running: false, lastRunAt: this.now, nextRunAt: nextRun(this.now, null, endsUnseen) });
		for (const each of this.rows.filter((other) => other.name === row.name && loops.has(other.loop))) {
			each.nextRunAt = epochPlus(this.now, inMs);
			if (each.wanted === "") each.wanted = "soon";
		}
		this.#isWoken = true;
	}
}
