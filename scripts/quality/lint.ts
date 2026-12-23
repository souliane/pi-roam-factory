// Biome over everything, against the list of known faults. `--shorten`: takes out of the list what is repaired.

import { spawnSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { counted, differences, type Found, type Known, longer, total } from "./known.ts";
import { ROOT } from "./repository.ts";

type Said = {
	readonly summary: { readonly unchanged: number; readonly diagnosticsNotPrinted: number };
	readonly diagnostics: readonly {
		readonly category: string;
		readonly message: string;
		readonly location: { readonly path: string; readonly start?: { readonly line: number } };
	}[];
};

const LIST = join(ROOT, "scripts/quality/known.json");

const { stdout, stderr } = spawnSync("biome", ["check", "--reporter=json", "--max-diagnostics=none", "."], {
	cwd: ROOT,
	encoding: "utf8",
	maxBuffer: 2 ** 28,
});
if (!stdout.startsWith("{")) throw new Error(`Biome didn't run: ${stdout}${stderr}`);
const { summary, diagnostics }: Said = JSON.parse(stdout);
if (summary.unchanged === 0 || summary.diagnosticsNotPrinted > 0)
	throw new Error(`Biome left something out: ${stderr}`);

const found = diagnostics.map(
	({ category, message, location }): Found => ({
		file: location.path,
		line: location.start?.line ?? 1,
		rule: category,
		says: message,
	}),
);
const known: Known = JSON.parse(await readFile(LIST, "utf8"));

if (process.argv.includes("--shorten")) {
	const refused = longer(known, counted(found));
	if (refused.length > 0) throw new Error(refused.join("\n"));
	await writeFile(LIST, `${JSON.stringify(counted(found), null, "\t")}\n`);
	console.log(`${total(counted(found))} known faults are left.`);
} else {
	const faults = differences(found, known);
	for (const fault of faults) console.error(fault);
	if (faults.length > 0) console.error("Repair what is new. `npm run lint:shorten` takes out what is repaired.");
	console.error(`Found ${faults.length} errors.`);
	console.log(`${total(known)} known faults are still to be repaired.`);
	process.exitCode = faults.length > 0 ? 1 : 0;
}
