// Runs every check that needs no network and no test (`npm run check`), all of them even if one fails, and says which.
// `--json` says only how many faults each found: the gate compares them.

import { spawn } from "node:child_process";
import { once } from "node:events";
import { text } from "node:stream/consumers";
import { faultsIn } from "./faults.ts";
import { pluginFolders, ROOT } from "./repository.ts";

const CHECKS: Readonly<Record<string, readonly string[]>> = {
	"types (TypeScript)": ["tsc", "-p", "."],
	"every file is looked at (TypeScript)": ["node", "scripts/quality/all-typed.ts"],
	"lint and format (Biome)": ["biome", "check", "--error-on-warnings", "."],
	"nothing unused (knip)": ["knip", "--no-progress"],
	"nothing unwired": ["node", "scripts/quality/unwired.ts"],
	"who imports whom (dependency-cruiser)": ["depcruise", "plugins", "scripts"],
	"borders between the plugins (dependency-cruiser)": [
		"depcruise",
		"--config",
		".dependency-cruiser.borders.mjs",
		"plugins",
	],
	"nothing copied (jscpd)": ["jscpd", "plugins", "scripts"],
	"git's hooks are there": ["node", "scripts/quality/hooks.ts"],
	"one Node version": ["node", "scripts/quality/node-version.ts"],
	"one version of ours": ["node", "scripts/quality/one-version.ts"],
	"published changelogs stay": ["node", "scripts/quality/changelogs.ts"],
	"links, pictures and the menu of the site": ["node", "scripts/site/site.ts", "check"],
	...Object.fromEntries(
		(await pluginFolders()).map((folder) => [`${folder} (Pi Roam)`, ["pi-roam", "plugin", "check", folder]]),
	),
};

const results = await Promise.all(
	Object.entries(CHECKS).map(async ([name, [program = "", ...args]]) => {
		const child = spawn(program, args, { cwd: ROOT });
		const [out, err, [code]] = await Promise.all([text(child.stdout), text(child.stderr), once(child, "close")]);
		const said = `${out}${err}`;
		return { name, faults: code === 0 ? 0 : faultsIn(program, said), said };
	}),
);

if (process.argv.includes("--json")) {
	console.log(JSON.stringify(Object.fromEntries(results.map(({ name, faults }) => [name, faults]))));
} else {
	for (const { name, faults, said } of results) if (faults > 0) console.error(`\n── ${name}\n${said}`);
	for (const { name, faults } of results) console.log(faults === 0 ? `✔ ${name}` : `✖ ${name}: ${faults}`);
}
process.exitCode = results.every(({ faults }) => faults === 0) ? 0 : 1;
