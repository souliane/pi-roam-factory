// Does TypeScript see every file? It leaves out `a.tsx` without a word when `a.ts` stands beside it, and whatever its
// settings don't take in. What it doesn't see, it finds no fault in.

import { spawnSync } from "node:child_process";
import { glob } from "node:fs/promises";
import { join } from "node:path";
import { ROOT } from "./repository.ts";

const { stdout, stderr } = spawnSync("tsc", ["-p", ".", "--listFilesOnly"], { cwd: ROOT, encoding: "utf8" });
const seen = new Set(stdout.split("\n").map((line) => line.trim()));
const unseen: string[] = [];
let files = 0;
for (const folder of ["plugins", "scripts"])
	for await (const file of glob("**/*.{ts,tsx}", { cwd: join(ROOT, folder), exclude: ["**/node_modules/**"] })) {
		files += 1;
		if (!seen.has(join(ROOT, folder, file))) unseen.push(join(folder, file));
	}

if (files === 0 || unseen.length === files) throw new Error(`TypeScript named no file of ours. ${stderr}`);
for (const file of unseen)
	console.error(`TypeScript doesn't look at ${file}: is there one of the same name beside it?`);
process.exitCode = unseen.length > 0 ? 1 : 0;
