// Every shape the plugin stores or speaks with older code, by name and version, with Pi Roam's fingerprint of it.
// `stored-shapes.json` is the record: `npm run shapes` adds what is new to it, and refuses a shape that changed at the
// same version, since a store that has it would no longer open.

import { readFileSync, writeFileSync } from "node:fs";
import * as contract from "../contract.ts";
import * as jobs from "../jobs.ts";
import * as ownJobs from "../own-loop-jobs.ts";
import { ResultKind } from "../own-loop-result.ts";
import * as ownTables from "../own-loop-tables.ts";
import { OwnLoopNews } from "../own-loops.ts";
import { Pictures } from "../picture-store.ts";
import { FactoryPlace } from "../place.ts";
import * as question from "../question.ts";
import * as reports from "../reports.ts";
import * as scores from "../score-tables.ts";
import { StepRows } from "../step-store.ts";
import { StrangerReviewKind } from "../stranger-review.ts";
import * as tables from "../tables.ts";

const FILE = new URL("./stored-shapes.json", import.meta.url);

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

/** Today's shapes: every table (with its older versions), job, kind and request the plugin exports. */
export function shapes(): Record<string, string> {
	const all = [
		contract,
		question,
		jobs,
		ownJobs,
		ownTables,
		reports,
		scores,
		tables,
		{ ResultKind, OwnLoopNews, Pictures, StepRows, StrangerReviewKind, FactoryPlace },
	];
	const found = all
		.flatMap((module) => Object.values(module) as unknown[])
		.map((each) => (typeof each === "object" && each !== null && "contract" in each ? each.contract : each));
	return Object.fromEntries(
		found
			.filter(isShape)
			.map((shape) => [`${sortOf(shape)} ${shape.name} ${shape.version}`, shape.fingerprint] as const)
			.sort(([a], [b]) => a.localeCompare(b)),
	);
}

/** What is recorded. */
export function recorded(): Record<string, string> {
	return JSON.parse(readFileSync(FILE, "utf8"));
}

/** The shapes that changed without a new version. */
export function changed(before: Record<string, string>, now: Record<string, string>): string[] {
	return Object.keys(now).filter((key) => key in before && before[key] !== now[key]);
}

if (import.meta.main) {
	const before = recorded();
	const now = shapes();
	const wrong = changed(before, now);
	if (wrong.length > 0) throw new Error(`Give these a new version, with a way from the old one: ${wrong.join(", ")}`);
	writeFileSync(FILE, `${JSON.stringify({ ...before, ...now }, Object.keys({ ...before, ...now }).sort(), "\t")}\n`);
}
