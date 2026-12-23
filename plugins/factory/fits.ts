// Whether a value from outside is what a schema says, as a type.

import { checkValue, type Schema, type Static } from "@earendil-works/pi-roam/v1";

export function fits<S extends Schema>(schema: S, value: unknown): value is Static<S> {
	return checkValue(schema, value) === undefined;
}
