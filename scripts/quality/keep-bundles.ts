// Loaded into every process of a counted run (`measured.ts`). Pi Roam builds each facet into one script and runs it from
// memory, so V8 counts under a name that is no file. This keeps each such script of ours, with its source map, where the
// report can find it.

import { mkdirSync, writeFileSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { join } from "node:path";
import vm from "node:vm";
import { bundleFile, bundlesIn, pluginsOf, type Run, WHOLE } from "./bundles.ts";

const { COVERAGE_RUN } = process.env;
// Not there: a test started this process with an environment of its own.
const run: Run = COVERAGE_RUN === undefined ? WHOLE : JSON.parse(COVERAGE_RUN);
const bundles = bundlesIn(run.folder);
const ours = pluginsOf(run.root);
mkdirSync(bundles, { recursive: true });

vm.Script = class extends vm.Script {
	constructor(source: string, options?: vm.ScriptOptions | string) {
		super(source, options);
		const name = typeof options === "string" ? options : options?.filename;
		const file = name === undefined ? null : bundleFile(name, ours);
		if (file !== null) writeFileSync(join(bundles, file), source);
	}
};
syncBuiltinESMExports();
