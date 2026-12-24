// What comes from outside as JSON text, looked at before it is used.

import { checkValue, type Schema, type Static } from "@earendil-works/pi-roam/v1";

/** The object `text` holds; an empty one for anything else, so that no field of it is there. */
export function objectIn(text: string): Readonly<Record<string, unknown>> {
	// biome-ignore lint/plugin: a frame that is no JSON says nothing we know, which is what the empty object means
	try {
		return fieldsOf(JSON.parse(text));
	} catch {
		return {};
	}
}

/** `value`'s fields; none when it has none. */
export function fieldsOf(value: unknown): Readonly<Record<string, unknown>> {
	return isObject(value) ? value : {};
}

export function isObject(value: unknown): value is Readonly<Record<string, unknown>> {
	return typeof value === "object" && value !== null;
}

/** Whether `value` is what `schema` describes. */
export function fits<S extends Schema>(schema: S, value: unknown): value is Static<S> {
	return checkValue(schema, value) === undefined;
}

/** `value` when it is a text. */
export function textOf(value: unknown): string | undefined {
	return typeof value === "string" ? value : undefined;
}
