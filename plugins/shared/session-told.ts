// Whether a session of a plugin was given its work already, read from its transcript: after a restart nothing that only
// its first message needs is asked for again.

import type { Ctx, PiRoamPrincipal, PluginName, SessionId } from "@earendil-works/pi-roam/v1";
import { withTicks } from "@earendil-works/pi-roam/v1";
import { inputAuthor } from "@earendil-works/pi-roam/v1/harness";
import { AgentConversation } from "@earendil-works/pi-roam/v1/sessions";
import { summaryOf } from "./session-summary.ts";

/** Whether `plugin` spoke to `session` before. One that is archived or gone counts as told: nobody tells it anything. */
export async function wasTold(session: SessionId, plugin: PluginName, ctx: Ctx<PiRoamPrincipal>): Promise<boolean> {
	const summary = await summaryOf(session, ctx);
	if (summary === undefined) return true;
	if (summary === null) return false;
	const read = withTicks(await ctx.get(AgentConversation, { session, conversation: summary.main }), "read");
	if (read === undefined) throw new Error("The server may not read this session");
	const { items } = await read.entries({ order: "ascending", limit: 100 }, ctx);
	return items.some((entry) => {
		// biome-ignore lint/nursery/noUnsafeTypeAssertion: an entry as Pi hands it out
		const author = inputAuthor(entry as Parameters<typeof inputAuthor>[0]);
		return author?.kind === "plugin" && author.plugin === plugin;
	});
}
