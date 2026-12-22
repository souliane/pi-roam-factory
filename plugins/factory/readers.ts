// Who may look at what belongs to a factory but is an object of its own: whoever may see the factory itself.

import { type AdmitSelf, allow, deny, type PiRoamPrincipal, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { callerOfPrincipal, givesTo } from "@earendil-works/pi-roam/v1/server";
import type { FactoryId } from "./contract.ts";
import { messages } from "./messages.ts";

const LET_IN = allow({});
const NOT_LET_IN = deny("souliane.factory: no factory to read here", messages.message("notLetIn"));

/** Lets in who has Read on the factory `thing`, seen from `workspace`. */
export function readersOf(
	self: AdmitSelf,
	{ workspace, thing }: { readonly workspace: WorkspaceId; readonly thing: FactoryId },
	principal: PiRoamPrincipal,
) {
	return self.derive([givesTo(self, workspace, callerOfPrincipal(principal))], ([given]) =>
		// The id is the caller's text: looked up only by its own key.
		Object.hasOwn(given, thing) && given[thing]?.ticks.includes("read") === true ? LET_IN : NOT_LET_IN,
	);
}
