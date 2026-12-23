// Acting in the name of a person a plugin works for: its sessions are made and its questions asked as theirs, so what
// they may do is what it may do, and each access is judged again at every use.

import { type Context, type Ctx, invalid, type PersonId, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { People, type ServerRuntime } from "@earendil-works/pi-roam/v1/server";

/** Runs `fn` as `person`; refused once they are no longer here. */
export async function asPerson<T>(
	host: ServerRuntime["host"],
	person: PersonId,
	fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>,
	context: Context,
): Promise<T> {
	const named = await host.root(async (ctx) => (await ctx.get(People, {})).named({ person }, ctx), context);
	if (named === null)
		throw invalid("args", "The person this works for is gone: somebody else has to change its settings once.");
	return host.root(fn, context, { principal: { kind: "person", person, name: named.name } });
}
