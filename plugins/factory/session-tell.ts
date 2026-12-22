// A word of the factory's to a session's agent.

import type { Ctx, PiRoamPrincipal, SessionId } from "@earendil-works/pi-roam/v1";
import { SessionControl } from "@earendil-works/pi-roam/v1/sessions";
import { factoryPlugin } from "./plugin.ts";

/** Gives the agent `text`; placed once per `requestId`, however often this runs. */
export async function tell(
	session: SessionId,
	text: string,
	requestId: string,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<void> {
	const author = { kind: "plugin", plugin: factoryPlugin.name, name: "Factory" } as const;
	await (await ctx.get(SessionControl, { session })).send({ text, author, requestId }, ctx);
}
