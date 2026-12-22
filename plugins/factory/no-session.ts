// A session that can't even be made is no failed try of an agent: what is wrong is the factory's own, and a person can
// put it right. Here it is in words, with where to do that and without any ids.

import type { Ctx, PiRoamPrincipal, WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { modelOfferedCheck, nearestDefaults } from "@earendil-works/pi-roam/v1/server/sessions";
import { wordsOf } from "./engine-call.ts";
import { isClosed, letDown } from "./fence/close.ts";
import { refusal } from "./rows.ts";
import type { FactoryLine } from "./tables.ts";
import { MODEL_WHY } from "./texts.ts";

/** Why a session could not be made, for a person. */
export function whyNoSession(error: unknown): string {
	const words = wordsOf(error);
	if (/\bmodel\b.*\bis not offered\b/.test(words)) return MODEL_WHY.gone;
	const plain = words.replace(/^[a-z-]+: /, "").replaceAll(/\s*\b[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\b/g, "");
	return `No session could be started: ${plain.replace(/\.?$/, ".")}`;
}

/** What a new session there starts with. A closed place shows what is new further up only once it is let down. */
async function defaultModel(workspace: WorkspaceId, ctx: Ctx<PiRoamPrincipal>) {
	if (await isClosed(workspace, ctx)) await letDown(workspace, [], ctx);
	return (await nearestDefaults(workspace, ctx)).model;
}

/** The model of new sessions, or why there is none that can be used. */
export type Found =
	| { readonly kind: "ready"; readonly model: ModelChoice }
	| { readonly kind: "none" | "refused"; readonly why: string };

/** The model new sessions at `workspace` would get before one is made: the one chosen for them, else Pi's default. */
export async function modelOf(
	{ workspace, model }: Pick<FactoryLine, "workspace" | "model">,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<Found> {
	const chosen = model ?? (await defaultModel(workspace, ctx));
	if (chosen === null) return { kind: "none", why: MODEL_WHY.none };
	const needs = modelOfferedCheck(workspace, chosen);
	try {
		if (needs.kind === "check") await needs.check(ctx);
		return { kind: "ready", model: chosen };
	} catch (error) {
		ctx.abortSignal?.throwIfAborted();
		return { kind: "refused", why: whyNoSession(error) };
	}
}

/** Refuses to let loops run at `workspace` whose agents, with these `models`, would have none to think with. */
export async function mustHaveModels(
	workspace: WorkspaceId,
	models: readonly (ModelChoice | null)[],
	ctx: Ctx<PiRoamPrincipal>,
): Promise<void> {
	if (models.includes(null) && (await defaultModel(workspace, ctx)) === null) throw refusal("modelFirst");
}
