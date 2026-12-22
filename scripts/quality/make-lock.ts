// Makes `package-lock.json` anew (`npm run lock`, after a change in a package.json; `npm run lock -- fresh` takes the
// newest of everything). npm asks a registry of ours, which passes on npm's answers without what is newer than a week.
// It works in an empty folder, because npm takes what lies in a node_modules for part of the tree.

import { spawn } from "node:child_process";
import { once } from "node:events";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { createServer, type ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isTooNew, REGISTRY } from "./package-age.ts";
import { packageFiles, ROOT } from "./repository.ts";

type Listing = {
	readonly name: string;
	readonly versions: Record<string, unknown>;
	readonly time: Record<string, string>;
	readonly "dist-tags": Record<string, string>;
};

const now = Date.now();

const registry = createServer((request, response) => {
	pass(request.url ?? "/", response).catch((error: unknown) => {
		response.writeHead(502).end(String(error));
	});
});
registry.listen(0, "127.0.0.1");
await once(registry, "listening");
const address = registry.address();
if (address === null || typeof address === "string") throw new Error("The registry has no port.");

const folder = await mkdtemp(join(tmpdir(), "lock-"));
try {
	const files = [...(await packageFiles()), ...(process.argv.includes("fresh") ? [] : ["package-lock.json"])];
	for (const file of files) await cp(join(ROOT, file), join(folder, file), { recursive: true });
	const npm = spawn(
		"npm",
		["install", "--package-lock-only", "--ignore-scripts", `--registry=http://127.0.0.1:${address.port}/`],
		{
			cwd: folder,
			stdio: "inherit",
		},
	);
	const [code] = await once(npm, "exit");
	if (code === 0) await cp(join(folder, "package-lock.json"), join(ROOT, "package-lock.json"));
	process.exitCode = code ?? 1;
} finally {
	await rm(folder, { recursive: true });
	registry.close();
}

async function pass(url: string, response: ServerResponse): Promise<void> {
	const answer = await fetch(new URL(url, REGISTRY));
	const isJson = answer.headers.get("content-type")?.includes("json") ?? false;
	response.writeHead(answer.status, { "content-type": answer.headers.get("content-type") ?? "text/plain" });
	if (!(isJson && answer.ok)) {
		response.end(Buffer.from(await answer.arrayBuffer()));
		return;
	}
	const listing: Listing = await answer.json();
	response.end(JSON.stringify(listing.versions ? withoutTheNew(listing) : listing));
}

function withoutTheNew(listing: Listing): Listing {
	const old = ([version]: [string, unknown]) => !isTooNew(listing.name, listing.time[version], now);
	const versions = Object.fromEntries(Object.entries(listing.versions).filter(old));
	const tags = Object.entries(listing["dist-tags"]).filter(([, version]) => version in versions);
	const newest = Object.keys(versions)
		.filter((version) => !version.includes("-"))
		.toSorted((a, b) => Date.parse(listing.time[a] ?? "") - Date.parse(listing.time[b] ?? ""))
		.at(-1);
	return { ...listing, versions, "dist-tags": { ...(newest ? { latest: newest } : {}), ...Object.fromEntries(tags) } };
}
