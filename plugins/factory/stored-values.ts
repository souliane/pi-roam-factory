// What the tables' columns are made of again and again.

import { arr, nul, type Schema, str, union } from "@earendil-works/pi-roam/v1";

export const noneOr = <T>(schema: Schema<T>) => union([schema, nul()]);

export const Texts = arr(str());

/** An id is a text with a mark, which counts as an object. */
type Stored<T> = T extends string ? T : T extends object ? { -readonly [K in keyof T]: Stored<T[K]> } : T;

/** `value` as a column takes it: the tables' types know no `readonly`. */
export function stored<const T>(value: T): Stored<T> {
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: the same value; a table writes it down and changes nothing in it
	return value as Stored<T>;
}
