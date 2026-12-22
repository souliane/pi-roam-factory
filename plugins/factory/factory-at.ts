// Which factory a part of its view is in, for what reaches it by its address: its pictures and its histories.

import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { createContext, useContext } from "react";
import type { FactoryId } from "./contract.ts";

/** A factory as the reader sees it. */
export type FactoryAt = { readonly workspace: WorkspaceId; readonly thing: FactoryId };

export const FactoryAt = createContext<FactoryAt | undefined>(undefined);

/** The factory around; only below `FactoryAt`. */
export function useFactoryAt(): FactoryAt {
	const at = useContext(FactoryAt);
	if (at === undefined) throw new Error("no factory around");
	return at;
}
