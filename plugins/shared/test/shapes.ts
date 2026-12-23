// The record of every shape a plugin stores or speaks with older code, by name and version, with Pi Roam's fingerprint of
// it. A plugin's `test/stored-shapes.json` is its record: `npm run shapes` adds what is new to it, and refuses a shape
// that changed at the same version, since a store that has it would no longer open.

import { readFileSync, writeFileSync } from "node:fs";
import { type Schema, schemaFingerprint } from "@earendil-works/pi-roam/v1";

type Shape = { readonly name: string; readonly version: number; readonly fingerprint: string };

function isShape(value: unknown): value is Shape {
	return typeof value === "object" && value !== null && "fingerprint" in value && "version" in value;
}

/** What a shape is of: a job and a request may have the same name. */
function sortOf(shape: Shape): string {
	if ("columns" in shape) return "table";
	if ("args" in shape) return "job";
	return "answer" in shape ? "request" : "kind";
}

/** The contracts of a kind, from its first version to its newest: whoever holds an older one is let in by its shape. */
function versionsOf(value: unknown): readonly unknown[] {
	if (typeof value !== "object" || value === null || !("contract" in value)) return [value];
	const info = "info" in value ? value.info : undefined;
	if (typeof info !== "object" || info === null || !("versions" in info) || !Array.isArray(info.versions))
		return [value.contract];
	return info.versions.map(({ contract }: { readonly contract: unknown }) => contract);
}

type Summary = { readonly version: number; readonly schema: Schema };

function isSummary(value: unknown): value is Summary {
	return typeof value === "object" && value !== null && "version" in value && "schema" in value;
}

/**
 * What a kind says of itself in Pi's lists, which Pi stores with its version, too. For a kind of workspace, which has no
 * contract, that is all there is of it in the store.
 */
function summaryOf(value: unknown): readonly (readonly [string, string])[] {
	if (typeof value !== "object" || value === null || !("info" in value) || !("name" in value)) return [];
	const { info, name } = value;
	const summary = typeof info === "object" && info !== null && "summary" in info ? info.summary : undefined;
	if (!isSummary(summary)) return [];
	return [[`summary ${name} ${summary.version}`, schemaFingerprint(summary.schema, "summary")]];
}

/**
 * Today's shapes: every table, job, kind and request that `modules` export, a kind with each version it still knows, and
 * the summary of each kind.
 */
export function shapesOf(modules: readonly object[]): Record<string, string> {
	const all = modules.flatMap((module) => Object.values(module) as unknown[]);
	const shapes = all
		.flatMap(versionsOf)
		.filter(isShape)
		.map((shape) => [`${sortOf(shape)} ${shape.name} ${shape.version}`, shape.fingerprint] as const);
	return Object.fromEntries([...shapes, ...all.flatMap(summaryOf)].sort(([a], [b]) => a.localeCompare(b)));
}

/** What is recorded in `file`. */
export function recordedIn(file: URL): Record<string, string> {
	return JSON.parse(readFileSync(file, "utf8"));
}

/** The shapes that changed without a new version. */
export function changed(before: Record<string, string>, now: Record<string, string>): string[] {
	return Object.keys(now).filter((key) => key in before && before[key] !== now[key]);
}

/** Adds what is new in `now` to `file`. */
export function record(file: URL, now: Record<string, string>): void {
	const before = recordedIn(file);
	const wrong = changed(before, now);
	if (wrong.length > 0) throw new Error(`Give these a new version, with a way from the old one: ${wrong.join(", ")}`);
	const all = { ...before, ...now };
	writeFileSync(
		file,
		`${JSON.stringify(
			all,
			Object.keys(all).toSorted((a, b) => (a < b ? -1 : 1)),
			"\t",
		)}\n`,
	);
}
