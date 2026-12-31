// What of our files ran, from the counts Node kept of a run: which files are measured, and how often each of their
// lines, branches and functions ran.

import { globSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import coverage, { type CoverageMap } from "istanbul-lib-coverage";
import v8ToIstanbul from "v8-to-istanbul";
import type { Run } from "./bundles.ts";

type Range = { readonly startOffset: number; readonly endOffset: number; readonly count: number };
type Script = {
	readonly scriptId: string;
	readonly url: string;
	readonly functions: { functionName: string; ranges: Range[]; isBlockCoverage: boolean }[];
};
type SourceMap = Extract<Parameters<typeof v8ToIstanbul>[2], { readonly sourceMap: unknown }>["sourceMap"]["sourcemap"];
/** What a page was made of as it was loaded: V8 counts in that text, of which only the lengths of the lines are kept. */
type Loaded = { readonly lineLengths: readonly number[]; readonly data: SourceMap | null };
type Counts = {
	readonly result: readonly Script[];
	readonly "source-map-cache"?: Readonly<Record<string, Loaded>>;
};

const require = createRequire(import.meta.url);
/** It brings no types, so nothing else can import it. */
const { mergeProcessCovs }: { mergeProcessCovs: (all: readonly Counts[]) => Counts } = require("@bcoe/v8-coverage");

/** What starts by itself and is judged by what it does, and what runs in a page of its own. */
const LEFT_OUT =
	/^(?:scripts\/quality\/(?:all-typed|browser|bundles|check|coverage|gate|keep-bundles|packages|make-lock|quick|repository|turn)|scripts\/site\/site|plugins\/factory\/engine\/in-page)\.ts$/;

function isMeasured(path: string): boolean {
	return (
		/^(?:plugins\/.+\.tsx?|scripts\/.+\.ts)$/.test(path) &&
		!/\/(?:test|node_modules)\//.test(path) &&
		!LEFT_OUT.test(path)
	);
}

/** Of a run whose counts lead to the sources (`toSources`). A file that no test loads counts as never run. */
export async function reportOf({ root, folder }: Run): Promise<CoverageMap> {
	const raw = join(folder, "raw");
	const counted = readdirSync(raw).map((name): Counts => JSON.parse(readFileSync(join(raw, name), "utf8")));
	const made = new Map(counted.flatMap((each) => Object.entries(each["source-map-cache"] ?? {})));
	const loaded = new Set(counted.flatMap(({ result }) => result.map(({ url }) => url)));
	const files = globSync("{plugins,scripts}/**/*.{ts,tsx}", { cwd: root, exclude: ["**/node_modules", "**/test"] });
	const unloaded = files.map((file) => join(root, file)).filter((file) => !loaded.has(pathToFileURL(file).href));
	const report = coverage.createCoverageMap();
	for (const { url, functions } of mergeProcessCovs([{ result: unloaded.map(neverRun) }, ...counted]).result) {
		const isLeftOut = (path: string) => !isMeasured(relative(root, path));
		const script = v8ToIstanbul(fileURLToPath(url), 0, asLoaded(made.get(url)), isLeftOut);
		await script.load();
		script.applyCoverage(functions);
		report.merge(script.toIstanbul());
	}
	return report;
}

/** `undefined`: it ran as it stands in its file. */
function asLoaded(made: Loaded | undefined) {
	if (!made?.data) return undefined;
	const source = made.lineLengths.map((length) => `${".".repeat(length)}\n`).join("");
	return { source, originalSource: "", sourceMap: { sourcemap: made.data } };
}

function neverRun(file: string): Script {
	const ranges = [{ startOffset: 0, endOffset: statSync(file).size, count: 0 }];
	// By this name the converter knows that nothing of it ran.
	const functions = [{ functionName: "(empty-report)", ranges, isBlockCoverage: true }];
	return { scriptId: "0", url: pathToFileURL(file).href, functions };
}
