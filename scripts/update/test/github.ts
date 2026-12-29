// A stand-in for this repository on GitHub, on this machine: git is told to take it for the address Pi installs from.
// It holds one small plugin.

import { spawn } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** A plugin that keeps books and writes one at each start; `books` is how its table is declared. */
function shelf(books: string): string {
	return `import { contribute, defineFacet, evolveTable, method, obj, plugin, str } from "@earendil-works/pi-roam/v1";
import { ServerCommands } from "@earendil-works/pi-roam/v1/server";

const shelf = plugin("souliane.shelf");
const BooksV1 = shelf.table("books", { version: 1, columns: { id: str(), title: str() }, key: ["id"] });
const Books = ${books};
const Store = shelf.local("store", { version: 1, params: {}, members: { note: method(obj({})) } });

export default defineFacet((host) => {
	host.serve(Store, (_params, self) => {
		const rows = self.table(Books);
		return {
			note: async (_args, ctx) => {
				await self.tx(async (tx) => tx.put(rows, { id: "1", title: "Emma" }), ctx);
				return {};
			},
		};
	});
	contribute(host, shelf.id("start"), (self) => {
		const store = self.get(Store, {});
		self.onLive(async (ctx) => {
			await store.note({}, ctx);
		});
		self.contribute(ServerCommands, { name: "shelf", run: async () => null });
	});
});
`;
}

/** The states of the stand-in. The migration of `unopenable` throws, with a sign-in link in what it says. */
export const SHELF = {
	first: shelf("BooksV1"),
	newer: `${shelf("BooksV1")}// The newer one.\n`,
	newest: `${shelf("BooksV1")}// The newest one.\n`,
	unbuildable: `${shelf("BooksV1")}const = ;\n`,
	unopenable: shelf(`evolveTable(BooksV1, (t) =>
	t.add("first", str({ default: "" })).rows(() => {
		throw new Error("see http://127.0.0.1:1/_pi-roam/sign-in/owner/#not-for-eyes");
	}),
)`),
};

export type Ran = { readonly code: number | null; readonly out: string };

/** Runs a program in a session of its own, `input` typed into it, to its end. */
export function run(command: string, args: readonly string[], env: NodeJS.ProcessEnv, input = ""): Promise<Ran> {
	return new Promise((resolve, reject) => {
		const stdin = input === "" ? "ignore" : "pipe";
		const child = spawn(command, args, { env, detached: true, stdio: [stdin, "pipe", "pipe"], timeout: 200_000 });
		let out = "";
		for (const stream of [child.stdout, child.stderr])
			stream?.on("data", (text) => {
				out += String(text);
			});
		child.on("error", reject);
		child.on("close", (code) => resolve({ code, out }));
		// A program that asks nothing may be gone before the answer is typed.
		child.stdin?.on("error", (error: NodeJS.ErrnoException) => error.code === "EPIPE" || reject(error));
		child.stdin?.end(input);
	});
}

/** A repository on this machine that git takes for `https://github.com/<name>`. */
export class Repository {
	readonly #env: NodeJS.ProcessEnv;
	readonly #work: string;

	constructor(root: string, env: NodeJS.ProcessEnv, name: string) {
		this.#env = env;
		this.#work = join(root, "github", name);
		mkdirSync(join(this.#work, "plugins/shelf"), { recursive: true });
		const address = `[url "file://${this.#work}.git"]\n\tinsteadOf = https://github.com/${name}\n`;
		appendFileSync(join(root, "gitconfig"), address);
		writeFileSync(join(this.#work, "package.json"), '{"type":"module","chord":{"plugins":["plugins/*"]}}\n');
	}

	/** Publishes the plugin `id` as `server` says it, and answers the commit. */
	async publish(server: string, id = "souliane.shelf"): Promise<string> {
		const manifest = { name: id, version: "0.0.1", title: "Shelf", description: "Books." };
		writeFileSync(join(this.#work, "plugins/shelf/plugin.json"), JSON.stringify(manifest));
		writeFileSync(join(this.#work, "plugins/shelf/server.ts"), server);
		const origin = `${this.#work}.git`;
		if (!existsSync(origin)) {
			await this.#git("init", "--quiet", "--initial-branch=main");
			await this.#git("init", "--quiet", "--bare", "--initial-branch=main", origin);
		}
		await this.#git("add", "--all");
		const who = ["-c", "user.name=Test", "-c", "user.email=test@example.com"];
		await this.#git(...who, "commit", "--quiet", "--allow-empty", "--message=a state");
		await this.#git("push", "--quiet", origin, "HEAD:main");
		return (await this.#git("rev-parse", "HEAD")).trim();
	}

	async #git(...args: readonly string[]): Promise<string> {
		const { code, out } = await run("git", ["-C", this.#work, ...args], this.#env);
		if (code !== 0) throw new Error(`git ${args.join(" ")}: ${out}`);
		return out;
	}
}
