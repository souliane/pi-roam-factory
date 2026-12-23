// Which rows of a table belong to one factory, or to one piece of work of it.

import { and, type ColumnRef, eq } from "@earendil-works/pi-roam/v1";
import type { FactoryId } from "./contract.ts";

/** One piece of work; `name`: its repository's. */
export type Work = { readonly factory: FactoryId; readonly name: string; readonly key: string };

type OfFactory = { readonly factory: ColumnRef<FactoryId, "str"> };
type OfWork = OfFactory & Readonly<Record<"name" | "key", ColumnRef<string, "str">>>;

export function ofFactory(factory: FactoryId) {
	return (row: OfFactory) => eq(row.factory, factory);
}

export function ofWork({ factory, name, key }: Work) {
	return (row: OfWork) => and(eq(row.factory, factory), eq(row.name, name), eq(row.key, key));
}
