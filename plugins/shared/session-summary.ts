import type { Ctx, PiRoamPrincipal, SessionId } from "@earendil-works/pi-roam/v1";
import { Things } from "@earendil-works/pi-roam/v1/server";
import type { SessionSummary } from "@earendil-works/pi-roam/v1/sessions";

/** What a session's row says of it: `null` before it said anything, `undefined` once it is archived or removed. */
export async function summaryOf(
	session: SessionId,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<SessionSummary | null | undefined> {
	const [facts] = await (await ctx.get(Things, {})).factsOf({ rows: [session] }, ctx);
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: a row carries the summary of its kind, and a session's kind is this one.
	return facts === undefined ? undefined : (facts.summary as SessionSummary | null);
}
