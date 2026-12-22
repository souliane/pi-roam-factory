// The documentation as a small site. `node scripts/site/site.ts check` holds the links and pictures of every text (part
// of `npm run check`); `npm run site` also builds the site into .site/public, with Zensical, which uv fetches.

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cp, glob, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { ROOT } from "../quality/repository.ts";
import { type Files, faultsOf, pageOf, pageText } from "./pages.ts";

const OUT = join(ROOT, ".site");
const SETTINGS = join(ROOT, "scripts/site/zensical.toml");

/** One fixed version, and nothing it needs from after that day. */
const ZENSICAL = ["--exclude-newer", "2026-12-15", "--from", "zensical==0.1.6", "zensical"];

/** What draws the diagrams. The site brings it along: else every reader's browser would fetch it from somebody else. */
const MERMAID = {
	url: "https://unpkg.com/mermaid@12.4.1/dist/mermaid.min.js",
	sha256: "9b5293fd4b93ee841010d1089147c585d2a29a7f9605070d2a0d8d3c32f90820",
};

const files = await filesOfTheRepository();
const settings = await readFile(SETTINGS, "utf8");
const faults = faultsOf(
	files,
	[...settings.matchAll(/[=] "([^"]+\.md)"/g)].map(([, page = ""]) => page),
);
for (const fault of faults) console.error(fault);
if (faults.length > 0) process.exitCode = 1;
else if (process.argv[2] !== "check") await build();

/** Without what was made or fetched here. The evals' repositories are made to be worked on, and say what they like. */
async function filesOfTheRepository(): Promise<Files> {
	const files = new Map<string, string | null>();
	const exclude = ["**/node_modules", ".git", ".site", "coverage", ".stryker-tmp"];
	for await (const entry of glob("**", { cwd: ROOT, exclude, withFileTypes: true })) {
		if (!entry.isFile()) continue;
		const at = join(entry.parentPath, entry.name);
		const name = relative(ROOT, at);
		const isText = name.endsWith(".md") && !/^evals\/.+\//.test(name);
		files.set(name, isText ? await readFile(at, "utf8") : null);
	}
	return files;
}

async function build(): Promise<void> {
	await rm(OUT, { recursive: true, force: true });
	for (const [file, text] of files) {
		const page = pageOf(file);
		if (page === null || text === null) continue;
		const at = join(OUT, "docs", page);
		await mkdir(dirname(at), { recursive: true });
		await writeFile(at, pageText(file, text));
	}
	await cp(join(ROOT, "docs/pictures"), join(OUT, "docs/pictures"), { recursive: true });
	for (const icon of ["mark.png", "favicon.png"]) await cp(join(ROOT, "scripts/site", icon), join(OUT, "docs", icon));
	await writeFile(join(OUT, "docs/mermaid.min.js"), await mermaid());
	await writeFile(join(OUT, "zensical.toml"), settings);
	const args = [...ZENSICAL, "build", "--strict", "--clean", "--config-file", join(OUT, "zensical.toml")];
	const { status, error } = spawnSync("uvx", args, { cwd: ROOT, stdio: "inherit" });
	if (status !== 0)
		throw new Error("Zensical didn't build the site. It is started with uvx, which comes with uv.", { cause: error });
	console.log(`The site is in ${join(OUT, "public")}.`);
}

async function mermaid(): Promise<Buffer> {
	const answer = await fetch(MERMAID.url);
	const program = Buffer.from(await answer.arrayBuffer());
	const sha256 = createHash("sha256").update(program).digest("hex");
	if (sha256 !== MERMAID.sha256) throw new Error(`${MERMAID.url} isn't the file it was: ${sha256}`);
	return program;
}
