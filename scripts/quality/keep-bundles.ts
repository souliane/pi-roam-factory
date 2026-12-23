// Loaded into every process of a coverage run (`coverage.ts`). Pi Roam builds each facet into one script and runs it from
// memory, so V8 counts under a name that is no file. This keeps each such script of ours, with its source map, where the
// report can find it.

import { mkdirSync, writeFileSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { join } from "node:path";
import vm from "node:vm";
import { BUNDLES, bundleFile } from "./bundles.ts";

mkdirSync(BUNDLES, { recursive: true });

vm.Script = class extends vm.Script {
	constructor(source: string, options?: vm.ScriptOptions | string) {
		super(source, options);
		const name = typeof options === "string" ? options : options?.filename;
		const file = name === undefined ? null : bundleFile(name);
		if (file !== null) writeFileSync(join(BUNDLES, file), source);
	}
};
syncBuiltinESMExports();
