// Who a call or a socket comes from.

import type { Ctx, PiRoamPrincipal } from "@earendil-works/pi-roam/v1";

/** The signed-in person of `ctx`; `undefined` for anyone else. */
export function personIn(ctx: Ctx): Extract<PiRoamPrincipal, { readonly kind: "person" }> | undefined {
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: every host of a Pi has Pi Roam's principals
	const principal = ctx.principal as PiRoamPrincipal | undefined;
	return principal?.kind === "person" ? principal : undefined;
}
