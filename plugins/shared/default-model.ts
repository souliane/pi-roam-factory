import type { Ctx, PiRoamPrincipal, WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { nearestDefaults } from "@earendil-works/pi-roam/v1/server/sessions";
import { isClosed, letDown } from "./fence/close.ts";

/** What a new session at `workspace` thinks with; `null`: nobody chose a model there, so it couldn't think at all. */
export async function defaultModel(workspace: WorkspaceId, ctx: Ctx<PiRoamPrincipal>): Promise<ModelChoice | null> {
	// A closed place shows what is new further up only once it is let down.
	if (await isClosed(workspace, ctx)) await letDown(workspace, [], ctx);
	return (await nearestDefaults(workspace, ctx)).model;
}
