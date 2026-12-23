// The factory a person used last on this device: what the app opens on, and what the commands are about.

import { str, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { plugin, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { useEffect } from "react";
import type { Factory } from "./factories-seen.tsx";

/** Its id; `""`: none yet. */
const LastFactory = plugin("souliane.factory").pageSlot("last-factory", {
	initial: "",
	stored: { version: 1, schema: str({ max: 200 }) },
});

/** Remembers `thing` as the factory used last, while it shows. */
export function useRemembered(thing: Factory["thing"]): void {
	const [, setLast] = usePageSlot(LastFactory);
	useEffect(() => setLast(thing), [thing, setLast]);
}

/** The factory meant when none is named: the one in `place`, the only one, or the one used last while it is there. */
export function useLastFactory(factories: readonly Factory[] = [], place?: WorkspaceId): Factory | undefined {
	const [last] = usePageSlot(LastFactory);
	const here = factories.find(({ workspace }) => workspace === place);
	return here ?? (factories.length === 1 ? factories[0] : factories.find(({ thing }) => thing === last));
}
