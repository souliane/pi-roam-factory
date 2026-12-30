// Watching a session until its work ended: nothing in it works, and nobody is asked anything. It is stopped when its work
// is no longer wanted or takes too long. One whose model can't be reached is told to go on later, since that is no fault of
// the work.

import {
	type Ctx,
	type EpochMs,
	epochNow,
	idOf,
	type PiRoamPrincipal,
	type SessionId,
	SessionRequests,
	SessionRequestWrites,
	sleep,
	ThingsList,
	until,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import type { ConversationKey, ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import type { ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { AgentKind, SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import { letNeededDown } from "./fence/close.ts";
import { type Speaker, tell } from "./session.ts";
import { summaryOf } from "./session-summary.ts";

type Own = Ctx<PiRoamPrincipal>;

/** How a session ended. */
export type Ended = "finished" | "failed" | "stopped";

/** What watching needs of the store. */
export type WatchDesk = {
	/** Whether it shall stop: its work is no longer wanted. */
	readonly halted: (ctx: Ctx<PiRoamPrincipal>) => Promise<boolean>;
	/** Whether it waits for a person's answer now; told at each change. */
	readonly asks?: (asking: boolean, ctx: Ctx<PiRoamPrincipal>) => Promise<unknown>;
	/** Whether it waits for something that isn't a person's: then it isn't over, though nothing in it works. */
	readonly awaits?: (ctx: Ctx<PiRoamPrincipal>) => Promise<boolean>;
	/** Its model could not be reached (`why`): counts it, and answers how often so far. Nothing new starts until `until`. */
	readonly unreachable: (why: string, ctx: Ctx<PiRoamPrincipal>) => Promise<{ times: number; until: EpochMs }>;
	/** The model it works with, once there is one; `undefined`: its work is no longer wanted. */
	readonly model?: (ctx: Ctx<PiRoamPrincipal>) => Promise<ModelChoice | undefined>;
	/** The model chosen for it now, if it can be used. */
	readonly chosen?: (ctx: Ctx<PiRoamPrincipal>) => Promise<ModelChoice | undefined>;
	/** Its model answered again, or it has another one now. */
	readonly reached?: (ctx: Ctx<PiRoamPrincipal>) => Promise<unknown>;
};

/** A session at work. */
export type Watched = {
	readonly session: SessionId;
	/** What it was started for. */
	readonly run: string;
	/** How long it may work, the time it waits for a person left out. */
	readonly minutes: number;
	/** Who tells it to go on. */
	readonly from: Speaker;
};

/** How often a working session is looked at, and one that pauses. */
const LOOK_MS = 2000;
const PAUSE_LOOK_MS = 10_000;

/** How many quiet looks in a row are its end: between two runs of a session there may be a short gap. */
const QUIET_LOOKS = 2;

/** How often a session whose model can't be reached is told to go on before that counts as a failure of the work. */
const RETRIES = 8;

/** Watches a session until its work ended, and answers how. One that didn't finish asks nobody anything any more. */
export async function followed(
	host: ServerRuntime["host"],
	desk: WatchDesk,
	watched: Watched,
	ctx: Own,
): Promise<Ended> {
	const watch = new Watch(host, desk, watched, ctx);
	while (true) {
		const ended = await watch.look();
		if (ended !== undefined) {
			if (ended !== "finished") await letGo(host, watched.session, ctx);
			return ended;
		}
		await sleep(LOOK_MS, ctx);
	}
}

/** Ends what a session does that nobody waits for any more: its agent stops, and its open questions are taken back. */
export async function letGo(host: ServerRuntime["host"], session: SessionId, ctx: Own): Promise<void> {
	if ((await summaryOf(session, ctx)) === undefined) return;
	await (await ctx.get(SessionControl, { session })).stop({}, ctx);
	await asItself(
		host,
		session,
		async (own) => {
			const { rows } = await (await own.get(SessionRequests, { session })).page({ closed: false, limit: 100 }, own);
			const writes = await own.get(SessionRequestWrites, { session });
			for (const { request } of rows) await writes.withdraw({ request }, own);
		},
		ctx,
	);
}

class Watch {
	readonly #host: ServerRuntime["host"];
	readonly #desk: WatchDesk;
	readonly #watched: Watched;
	readonly #ctx: Own;
	#isAsking = false;
	#wasUnreachable = false;
	#gotModel = false;
	#workedMs = 0;
	#quiet = 0;

	constructor(host: ServerRuntime["host"], desk: WatchDesk, watched: Watched, ctx: Own) {
		this.#host = host;
		this.#desk = desk;
		this.#watched = watched;
		this.#ctx = ctx;
	}

	/** Looks once; answers how the session ended, once it did. */
	async look(): Promise<Ended | undefined> {
		if (await this.#desk.halted(this.#ctx)) return "stopped";
		const now = await stateOf(this.#host, this.#watched.session, this.#ctx);
		await this.#noteAsking(now.kind === "asking");
		if (now.kind === "gone") return "stopped";
		if (now.kind === "asking" || now.kind === "working") {
			this.#quiet = 0;
			return now.kind === "working" ? this.#worksOn() : undefined;
		}
		this.#quiet += 1;
		if (this.#quiet < QUIET_LOOKS) return undefined;
		if (!(await this.#awaits(now))) return this.#endedAs(now);
		// What it waited for starts its next run, and there may be a short gap before that.
		this.#quiet = 0;
		return undefined;
	}

	async #awaits({ kind }: Pick<State, "kind">): Promise<boolean> {
		return kind === "finished" && (await this.#desk.awaits?.(this.#ctx)) === true;
	}

	/** Nothing in it works any more: how it ended, or it is told to go on. */
	async #endedAs(now: Exclude<State, { readonly kind: "working" | "asking" | "gone" }>): Promise<Ended | undefined> {
		if (now.kind === "modelless") return this.#goOnWithModel(now.conversation);
		if (now.kind === "unreachable") return this.#goOnLater(now);
		if (this.#wasUnreachable) await this.#desk.reached?.(this.#ctx);
		return now.kind;
	}

	async #noteAsking(isAsking: boolean): Promise<void> {
		if (isAsking === this.#isAsking) return;
		this.#isAsking = isAsking;
		await this.#desk.asks?.(isAsking, this.#ctx);
	}

	#worksOn(): Ended | undefined {
		this.#workedMs += LOOK_MS;
		return this.#workedMs < this.#watched.minutes * 60_000 ? undefined : "failed";
	}

	/** It has no model: gives it one once there is one, which is no try. One that doesn't take it waits like any other. */
	async #goOnWithModel(conversation: ConversationKey): Promise<Ended | undefined> {
		const { session } = this.#watched;
		if (this.#desk.model === undefined || this.#gotModel) return this.#goOnLater({ conversation, why: "no model" });
		const model = await this.#desk.model(this.#ctx);
		if (model === undefined) return "stopped";
		this.#gotModel = true;
		await giveModel(session, { conversation, model }, this.#ctx);
		await this.#tellToGoOn("You have a model now.");
		this.#quiet = 0;
		return undefined;
	}

	/** Says `why` it can go on. Pi takes each id once, and a session may have several outages: so the id has the time. */
	async #tellToGoOn(why: string): Promise<void> {
		const { session, run, from } = this.#watched;
		await tell(session, `${why} Go on where you were.`, `${run}:${epochNow()}`, from, this.#ctx);
	}

	/** Whether the session goes on without the factory's word: somebody woke it, or it has ended well. */
	async #goesOnItself(): Promise<boolean> {
		return (await stateOf(this.#host, this.#watched.session, this.#ctx)).kind !== "unreachable";
	}

	/** Goes on with another model than the one that `failed`, if a person chose one meanwhile; answers whether. */
	async #takesAnother({ conversation }: Unreachable, failed: ModelChoice | null): Promise<boolean> {
		const { session } = this.#watched;
		const model = await this.#desk.chosen?.(this.#ctx);
		if (model === undefined || isSame(model, failed)) return false;
		await giveModel(session, { conversation, model }, this.#ctx);
		await this.#tellToGoOn("You have another model now.");
		return true;
	}

	/**
	 * Its model could not be reached: tells it to go on once the pause is over; `failed` after too many of them. The pause
	 * ends early when the session goes on by itself, or with another model.
	 */
	async #goOnLater(now: Unreachable): Promise<Ended | undefined> {
		const { session } = this.#watched;
		const failed = await modelIn(session, this.#ctx);
		const { times, until: goesOn } = await this.#desk.unreachable(now.why, this.#ctx);
		this.#wasUnreachable = true;
		if (times > RETRIES) return "failed";
		this.#quiet = 0;
		while (epochNow() < goesOn) {
			if (await this.#desk.halted(this.#ctx)) return "stopped";
			if ((await this.#goesOnItself()) || (await this.#takesAnother(now, failed))) {
				await this.#desk.reached?.(this.#ctx);
				return undefined;
			}
			await sleep(Math.min(PAUSE_LOOK_MS, Math.max(1, goesOn - epochNow())), this.#ctx);
		}
		await this.#tellToGoOn("Your model could not be reached.");
		return undefined;
	}
}

/** A session whose model can't be reached, which is no fault of the work. */
type Unreachable = { readonly conversation: ConversationKey; readonly why: string };

/** What a session does now. */
type State =
	| { readonly kind: "working" }
	| { readonly kind: "asking" }
	| { readonly kind: "gone" }
	| { readonly kind: Ended }
	| ({ readonly kind: "unreachable" } & Unreachable)
	/** Nobody chose a model for it, or the one it had isn't offered any more. */
	| { readonly kind: "modelless"; readonly conversation: ConversationKey };

/** Whether nothing in `session` works and nobody is asked anything in it. */
export async function isAtRest(host: ServerRuntime["host"], session: SessionId, ctx: Own): Promise<boolean> {
	const { kind } = await stateOf(host, session, ctx);
	return kind !== "working" && kind !== "asking";
}

async function stateOf(host: ServerRuntime["host"], session: SessionId, ctx: Own): Promise<State> {
	const summary = await summaryOf(session, ctx);
	// Archived or removed: a person ended it.
	if (summary === undefined) return { kind: "gone" };
	if (summary?.run === "busy" || (summary?.busy ?? 0) > 0)
		return { kind: (await asksSomebody(host, session, ctx)) ? "asking" : "working" };
	// The row follows the worker's report, which may be late: the worker itself says whether it works.
	const { state } = await (await ctx.get(SessionControl, { session })).answer({}, ctx);
	if (state === "working") return { kind: "working" };
	if (await asksSomebody(host, session, ctx)) return { kind: "asking" };
	if (summary?.run === "failed") return failureOf(session, ctx);
	return { kind: summary?.run === "stopped" ? "stopped" : "finished" };
}

/** What the failure of the session's newest run means: the model's, which holds for all sessions, or this one's own. */
async function failureOf(session: SessionId, ctx: Own): Promise<State> {
	const agent = await agentOf(session, ctx);
	if (agent === undefined) return { kind: "failed" };
	const { rows } = await until(agent.conversations, () => true, ctx);
	for (const { conversation, run } of rows) if (run.kind === "failed") return failureIn({ conversation, ...run });
	return { kind: "failed" };
}

/** Pi's words for a conversation it couldn't shorten. Where the model gave no summary, that holds for all sessions. */
const UNSHORTENED = /^Compaction (was aborted|failed: (?!Summarization failed:))/;

/** What a run's failure means. */
export function failureIn(run: {
	readonly conversation: ConversationKey;
	readonly reason: string;
	readonly detail?: string;
}): State {
	switch (run.reason) {
		case "model_error":
			if (UNSHORTENED.test(run.detail ?? "")) return { kind: "failed" };
			return { kind: "unreachable", conversation: run.conversation, why: run.detail ?? run.reason };
		case "no_model":
			return { kind: "modelless", conversation: run.conversation };
		default:
			return { kind: "failed" };
	}
}

/** The session's agent; `undefined`: it is gone. */
async function agentOf(session: SessionId, ctx: Own) {
	const { rows } = await until(
		(await ctx.get(ThingsList, { workspace: session, kind: AgentKind.name, from: "" })).list,
		() => true,
		ctx,
	);
	const [row] = rows;
	const thing = row === undefined ? undefined : idOf(AgentKind, row);
	return thing === undefined ? undefined : ctx.get(AgentKind.contract, { workspace: session, thing });
}

/** The model the session works with. */
async function modelIn(session: SessionId, ctx: Own): Promise<ModelChoice | null> {
	const agent = await agentOf(session, ctx);
	return agent === undefined ? null : until(agent.model, () => true, ctx);
}

/** Whether both are one model, however hard each thinks. */
function isSame({ provider, model }: ModelChoice, other: ModelChoice | null): boolean {
	return other?.provider === provider && other.model === model;
}

/** Has a conversation of the session go on with `model`. */
async function giveModel(
	session: SessionId,
	choice: { readonly conversation: ConversationKey; readonly model: ModelChoice },
	ctx: Own,
): Promise<void> {
	// Its provider may be newer than the session.
	await letNeededDown(session, ctx);
	const agent = await agentOf(session, ctx);
	if (agent === undefined) return;
	const configure = withTicks(agent, "configure");
	if (configure === undefined) throw new Error("The server may not choose a session's model");
	await configure.setModel(choice, ctx);
}

/** Whether a question of the session's agents is open: its answer starts the next run. */
function asksSomebody(host: ServerRuntime["host"], session: SessionId, ctx: Own): Promise<boolean> {
	return asItself(
		host,
		session,
		async (own) => {
			const requests = await own.get(SessionRequests, { session });
			return (await requests.page({ closed: false, limit: 1 }, own)).rows.length > 0;
		},
		ctx,
	);
}

/** Runs `fn` as `session`'s own worker, to which alone Pi shows what its agents ask. */
function asItself<T>(
	host: ServerRuntime["host"],
	session: SessionId,
	fn: (own: Own) => Promise<T>,
	ctx: Own,
): Promise<T> {
	return host.root(fn, ctx, { principal: { kind: "worker", session } });
}
