// Where a value doesn't have the shape a schema asks for, and what is asked for there, as data a page can put in words.
// For the schemas of `code.ts` and what they are made of. Pure.

import type { Schema } from "@earendil-works/pi-roam/v1";

/** The way to a value inside another: names of fields, and places in lists. */
export type Path = readonly (string | number)[];

/** What a value should have been. */
export type Wanted =
	| { readonly is: "number"; readonly min: number; readonly max: number }
	| { readonly is: "text"; readonly min: number; readonly max: number }
	| { readonly is: "list"; readonly min: number; readonly max: number }
	| { readonly is: "one"; readonly values: readonly string[] }
	| { readonly is: "form" | "yes-or-no" | "fields" };

/** Something of the wrong shape: a field nobody knows, one that is missing, or a value of another kind. */
export type Fault = { readonly path: Path } & (
	| { readonly kind: "unknown" }
	| { readonly kind: "missing"; readonly field: string }
	| { readonly kind: "wrong"; readonly wanted: Wanted }
);

/** What the builders of a schema write. */
type Shape = {
	readonly type?: string;
	readonly const?: unknown;
	readonly anyOf?: readonly Shape[];
	readonly properties?: Readonly<Record<string, Shape>>;
	readonly required?: readonly string[];
	readonly items?: Shape;
	readonly pattern?: string;
	readonly minimum?: number;
	readonly maximum?: number;
	readonly minLength?: number;
	readonly maxLength?: number;
	readonly minItems?: number;
	readonly maxItems?: number;
};

/** The faults of `value`; none: it has the shape. */
export function faultsOf(schema: Schema, value: unknown): Fault[] {
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: the builders write a schema as plain JSON Schema
	return faults(schema as Shape, value, []);
}

type Judge = (shape: Shape, value: unknown, path: Path) => Fault[];

/** By the type a schema names. */
const JUDGES: Readonly<Record<string, Judge>> = {
	null: (_shape, value, path) => (value === null ? [] : [wrong(path, { is: "one", values: ["null"] })]),
	boolean: (_shape, value, path) => (typeof value === "boolean" ? [] : [wrong(path, { is: "yes-or-no" })]),
	integer: (shape, value, path) => {
		const { minimum: min = 0, maximum: max = 0 } = shape;
		return numberFits(shape, value) ? [] : [wrong(path, { is: "number", min, max })];
	},
	string: (shape, value, path) => textWanted(shape, value).map((wanted) => wrong(path, wanted)),
	array: faultsOfList,
	object: faultsOfFields,
};

function faults(shape: Shape, value: unknown, path: Path): Fault[] {
	if (Object.hasOwn(shape, "const"))
		return value === shape.const ? [] : [wrong(path, { is: "one", values: [String(shape.const)] })];
	if (shape.anyOf !== undefined) return faultsOfAny(shape.anyOf, value, path);
	return JUDGES[shape.type ?? ""]?.(shape, value, path) ?? [];
}

function wrong(path: Path, wanted: Wanted): Fault {
	return { path, kind: "wrong", wanted };
}

function numberFits(
	{ minimum = Number.NEGATIVE_INFINITY, maximum = Number.POSITIVE_INFINITY }: Shape,
	value: unknown,
): boolean {
	return typeof value === "number" && Number.isInteger(value) && value >= minimum && value <= maximum;
}

function textWanted({ minLength = 0, maxLength = Number.POSITIVE_INFINITY, pattern }: Shape, value: unknown): Wanted[] {
	if (typeof value !== "string" || value.length < minLength || value.length > maxLength)
		return [{ is: "text", min: minLength, max: maxLength }];
	return pattern === undefined || new RegExp(pattern).test(value) ? [] : [{ is: "form" }];
}

function faultsOfList(
	{ minItems = 0, maxItems = Number.POSITIVE_INFINITY, items = {} }: Shape,
	value: unknown,
	path: Path,
): Fault[] {
	if (!Array.isArray(value) || value.length < minItems || value.length > maxItems)
		return [{ path, kind: "wrong", wanted: { is: "list", min: minItems, max: maxItems } }];
	// JSON knows no empty place: one is where something was taken out.
	return value.flatMap((each: unknown, index) => (each === undefined ? [] : faults(items, each, [...path, index])));
}

function faultsOfFields({ properties = {}, required = [] }: Shape, value: unknown, path: Path): Fault[] {
	if (!isFields(value)) return [{ path, kind: "wrong", wanted: { is: "fields" } }];
	const missing = required.filter((field) => !Object.hasOwn(value, field));
	return [
		...missing.map((field): Fault => ({ path, kind: "missing", field })),
		...Object.entries(value).flatMap(([field, each]): Fault[] => {
			const at = [...path, field];
			const shape = Object.hasOwn(properties, field) ? properties[field] : undefined;
			return shape === undefined ? [{ path: at, kind: "unknown" }] : faults(shape, each, at);
		}),
	];
}

/** Of several shapes the one `value` is meant to have tells its faults: the one with its `kind`, or the only object. */
function faultsOfAny(shapes: readonly Shape[], value: unknown, path: Path): Fault[] {
	if (shapes.some((shape) => faults(shape, value, path).length === 0)) return [];
	const values = shapes.flatMap((shape) => (Object.hasOwn(shape, "const") ? [String(shape.const)] : []));
	if (values.length > 0) return [wrong(path, { is: "one", values })];
	const meant = shapes.filter((shape) => shape.type !== "null");
	const kinds = meant.flatMap((shape) => kindOf(shape) ?? []);
	if (kinds.length > 0 && isFields(value)) return faultsOfKind(meant, value, path);
	return meant.slice(0, 1).flatMap((shape) => faults(shape, value, path));
}

function faultsOfKind(shapes: readonly Shape[], value: Readonly<Record<string, unknown>>, path: Path): Fault[] {
	if (!Object.hasOwn(value, "kind")) return [{ path, kind: "missing", field: "kind" }];
	const tagged = shapes.find((shape) => kindOf(shape) === value.kind);
	if (tagged !== undefined) return faults(tagged, value, path);
	return [wrong([...path, "kind"], { is: "one", values: shapes.map((shape) => String(kindOf(shape))) })];
}

function kindOf(shape: Shape): unknown {
	return shape.properties?.kind?.const;
}

/** Whether `value` is an object with fields. */
export function isFields(value: unknown): value is Readonly<Record<string, unknown>> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
