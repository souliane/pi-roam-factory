// A session needs a model before it is made. While there is none, or the chosen one isn't offered any more, everything
// stands still and says so; it goes on by itself once a person chose one, in the factory's settings or in Pi's.

import {
	type Ctx,
	type EpochMs,
	epochNow,
	epochPlus,
	type PiRoamPrincipal,
	sleep,
	type Tx,
} from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { type Found, modelOf } from "./no-session.ts";
import type { Desk } from "./session-run.ts";
import { goOn, hold } from "./store-acts.ts";
import type { Parts } from "./store-parts.ts";
import type { FactoryLine } from "./tables.ts";
import { waitsForModel } from "./texts.ts";

/** The pause between two looks for a model. */
const LOOK_MS = 5000;

/** How long before its end a pause is made longer. */
const EARLY_MS = 20_000;

/** The model chosen for a session now; `undefined`: none that can be used. */
export async function modelNow(desk: Pick<Desk, "read">, ctx: Ctx<PiRoamPrincipal>): Promise<ModelChoice | undefined> {
	const asked = await desk.read(ctx);
	if (asked === undefined) return undefined;
	const found = await modelOf({ workspace: asked.factory.workspace, model: asked.step.model }, ctx);
	return found.kind === "ready" ? found.model : undefined;
}

/** The model a session works with, once there is one; `undefined`: its work is no longer wanted. */
export async function modelThere(
	parts: Parts,
	desk: Pick<Desk, "read" | "halted">,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<ModelChoice | undefined> {
	for (; ; await sleep(LOOK_MS, ctx)) {
		const asked = await desk.read(ctx);
		if (asked === undefined || (await desk.halted(ctx))) return undefined;
		const found = await modelOf({ workspace: asked.factory.workspace, model: asked.step.model }, ctx);
		await noted(parts, asked.factory, found, ctx);
		if (found.kind === "ready") return found.model;
	}
}

/** Has the factory stand still while there is no model, and go on once there is one. */
async function noted(parts: Parts, row: FactoryLine, found: Found, ctx: Ctx<PiRoamPrincipal>): Promise<void> {
	const { factory, pause, pausedUntil } = row;
	if (found.kind === "ready") {
		if (waitsForModel(pause)) await parts.tx(async (tx) => goOn(parts, tx, factory), ctx);
		return;
	}
	// Made longer while it lasts, never for good: nothing stays held when this session is gone.
	if (pausedUntil <= epochPlus(epochNow(), EARLY_MS))
		await parts.tx(async (tx) => hold(parts, tx, factory, found.why, 1), ctx);
}

/**
 * Ends a pause for want of a model that is over: a session that waits makes it longer before that, so none does any more, such
 * as when its work was taken back. Whatever comes next says so again if there still is none.
 */
export async function endWaits(parts: Parts, tx: Tx, now: EpochMs): Promise<void> {
	for (const { factory, pause, pausedUntil } of await parts.rows.everyFactory(tx))
		if (waitsForModel(pause) && pausedUntil <= now) goOn(parts, tx, factory);
}
