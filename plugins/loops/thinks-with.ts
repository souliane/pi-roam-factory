// The model of a loop that was given none: what a new session there starts with. Where nobody chose a default for new
// sessions, Pi's pages show the first model offered as if it were one, and give it to the sessions people start there. A
// session made by the server gets none, so the loop takes the same one itself.

import { type Ctx, type PiRoamPrincipal, sleep, until, type WorkspaceId, withCancel } from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { SessionModels } from "@earendil-works/pi-roam/v1/providers";
import { defaultModel } from "../shared/default-model.ts";

/** Right after a start the providers say one after another what they offer; one that never does holds nobody up. */
const WAIT_MS = 10_000;

/** What a loop at `workspace` without a model of its own thinks with; `null`: Pi offers none at all. */
export async function thinksWith(workspace: WorkspaceId, ctx: Ctx<PiRoamPrincipal>): Promise<ModelChoice | null> {
	return (await defaultModel(workspace, ctx)) ?? (await firstOffered(workspace, ctx));
}

/** As Pi's pages find it: the first model of the nearest provider that has any, which is the last one listed. */
async function firstOffered(workspace: WorkspaceId, ctx: Ctx<PiRoamPrincipal>): Promise<ModelChoice | null> {
	const models = await ctx.get(SessionModels, { workspace, agents: "new" });
	const waiting = withCancel(ctx);
	try {
		const isKnown = until(models.complete, (isComplete) => isComplete, waiting.context);
		await Promise.race([isKnown, sleep(WAIT_MS, waiting.context)]);
	} finally {
		waiting.cancel(new Error("souliane.loops: waits no longer for the models"));
	}
	// Only the server is given the list: this has to run as the server.
	const nearest = ((await models.list?.({}, ctx)) ?? []).findLast((each) => each.models.length > 0);
	const [first] = nearest?.models ?? [];
	return nearest === undefined || first === undefined
		? null
		: { provider: nearest.provider, model: first.model, thinking: "medium" };
}
