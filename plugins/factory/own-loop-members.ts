// The own loops as a factory's holders reach them: its members over `OwnLoopStore`.

import {
	type Caller,
	type Ctx,
	forbidden,
	type PersonId,
	type PiRoamPrincipal,
	type Reference,
} from "@earendil-works/pi-roam/v1";
import type { Location, LocationInput } from "@earendil-works/pi-roam/v1/harness";
import type { FactoryId } from "./contract.ts";
import type { OwnLoopStore } from "./own-loop-store.server.ts";
import { placedWhen } from "./own-loop-times.ts";
import type { NewOwnLoop, OwnLoopChange, OwnLoopId } from "./own-loops.ts";
import { refusal } from "./rows.ts";

/** What the members are for: one factory, one caller, and how a place they name is checked. */
export type Of = {
	readonly factory: FactoryId;
	readonly caller: Caller;
	readonly store: Reference<typeof OwnLoopStore>;
	/** The location as its machine spells it, once the caller may use that machine. */
	readonly usable: (location: LocationInput, ctx: Ctx<PiRoamPrincipal>) => Promise<Location>;
};

/** The methods of a factory about its own loops. */
export function ownLoopMembers({ factory, caller, store, usable }: Of) {
	type Own = Ctx<PiRoamPrincipal>;
	return {
		switchOwnLoop: (args: { loop: OwnLoopId; on: boolean }, ctx: Own) => store.switch({ factory, ...args }, ctx),
		runOwnLoop: (args: { loop: OwnLoopId }, ctx: Own) => store.run({ factory, ...args }, ctx),
		// They come as a plugin of their own: one made here now would have to be moved there.
		addOwnLoop: async (_given: NewOwnLoop, _ctx: Own): Promise<{ loop: OwnLoopId }> => {
			throw refusal("loopsLater");
		},
		changeOwnLoop: async ({ loop, change }: { loop: OwnLoopId; change: OwnLoopChange }, ctx: Own) => {
			const { when, location, ...rest } = change;
			const placed = location === undefined || location === null ? location : await usable(location, ctx);
			return store.change(
				{
					factory,
					loop,
					person: personOf(caller),
					...rest,
					...(when === undefined ? {} : { when: placedWhen(when) }),
					...(placed === undefined ? {} : { location: placed }),
				},
				ctx,
			);
		},
		removeOwnLoop: (args: { loop: OwnLoopId }, ctx: Own) => store.remove({ factory, ...args }, ctx),
	};
}

function personOf(caller: Caller): PersonId {
	if (caller.kind !== "person") throw forbidden("souliane.factory: a person says what a loop does");
	return caller.person;
}
