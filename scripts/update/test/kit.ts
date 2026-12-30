// What the tests of `update.sh` share: a Pi made for one of them, never a real one, in a folder of its own, with
// stand-ins for GitHub and for systemd.

import assert from "node:assert/strict";
import {
	appendFileSync,
	chmodSync,
	cpSync,
	existsSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { it } from "node:test";
import { setTimeout as pause } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { type Ran, Repository, run, SHELF } from "./github.ts";

export const SCRIPT = fileURLToPath(new URL("../update.sh", import.meta.url));
export const SYSTEMD = fileURLToPath(new URL("./systemd", import.meta.url));
export const PI_ROAM = fileURLToPath(new URL("../../../node_modules/.bin", import.meta.url));
export const SOURCE = "git:github.com/souliane/pi-roam-factory";
const BOOKS = '"souliane.shelf.store:souliane.shelf.books"';

/** A test that updates a whole Pi takes minutes on a machine that others use. */
export const SLOW = { timeout: 900_000 };

/** Looks until `look` says yes; a test that runs out of time says what it waited for. */
export async function until(what: string, look: () => boolean | Promise<boolean>): Promise<void> {
	const end = Date.now() + 400_000;
	while (!(await look())) {
		assert.ok(Date.now() < end, `No ${what} after 400 seconds.`);
		await pause(50);
	}
}

/** The environment of a Pi made in `root`: its programs before the machine's, and nothing of the machine's Pi or git. */
export function environment(root: string): NodeJS.ProcessEnv {
	const path = [join(root, "bin"), PI_ROAM, dirname(process.execPath), process.env.PATH].join(delimiter);
	return {
		...process.env,
		PATH: path,
		GIT_CONFIG_GLOBAL: join(root, "gitconfig"),
		XDG_CONFIG_HOME: join(root, "config"),
		XDG_RUNTIME_DIR: join(root, "run"),
		PI_ROAM_DIR: join(root, "pi"),
		PI_ROAM_SERVICE: "",
		PI_ROAM_UPDATE_IDLE: "20",
		PI_ROAM_UPDATE_LOOK: "3",
	};
}

const made = new Set<MadePi>();

/** Ends every Pi a test file made, however its tests ended. */
export async function closeAll(): Promise<void> {
	for (const pi of made) await pi.close();
}

export class MadePi {
	readonly root: string;
	readonly env: NodeJS.ProcessEnv;
	readonly repository: Repository;
	readonly #isService: boolean;

	private constructor(isService: boolean) {
		this.root = mkdtempSync(join(tmpdir(), "update-"));
		this.env = environment(this.root);
		this.repository = new Repository(this.root, this.env, "souliane/pi-roam-factory");
		this.#isService = isService;
		cpSync(SYSTEMD, join(this.root, "bin"), { recursive: true });
		writeFileSync(join(this.root, "path"), this.env.PATH ?? "");
		made.add(this);
	}

	/** A running Pi with the first state installed: a service of the stand-in systemd, or started by `pi-roam`. */
	static async make({ isService = false } = {}): Promise<MadePi> {
		const pi = new MadePi(isService);
		await pi.repository.publish(SHELF.first);
		if (isService) await pi.command("systemctl", "--user", "start", "pi-roam.service");
		else await pi.roam("start", "--port", "0");
		await pi.answers();
		await pi.roam("plugin", "install", SOURCE, "--yes");
		return pi;
	}

	get dir(): string {
		return join(this.root, "pi");
	}

	get copies(): string {
		return `${this.dir}.update-copies`;
	}

	async command(command: string, ...args: readonly string[]): Promise<string> {
		const { code, out } = await run(command, args, this.env);
		if (code !== 0) throw new Error(`${command} ${args.join(" ")}: ${out}`);
		return out;
	}

	roam(...args: readonly string[]): Promise<string> {
		return this.command("pi-roam", ...args, "--dir", this.dir);
	}

	async status(): Promise<string> {
		return (await run("pi-roam", ["status", "--dir", this.dir], this.env)).out;
	}

	async answers(): Promise<void> {
		await until("Pi that runs", async () => (await this.status()).startsWith("running"));
	}

	/** `update.sh`, as a person runs it in a shell. */
	update(args: readonly string[] = [], input = ""): Promise<Ran> {
		return run("bash", [SCRIPT, ...args], this.env, input);
	}

	/** The plugin sources as Pi lists them. */
	async sources(): Promise<readonly { label: string; running: { commit: string } }[]> {
		return JSON.parse(await this.roam("plugin", "sources", "--json")).sources;
	}

	/** The commit of the stand-in that Pi runs. */
	async installed(): Promise<string> {
		return (await this.sources()).find(({ label }) => label.startsWith(SOURCE))?.running.commit ?? "";
	}

	/** The books in Pi's store: the plugin's own one, and what a person wrote. */
	books(): readonly string[] {
		const db = new DatabaseSync(join(this.dir, "server/store.sqlite"), { readOnly: true });
		const rows = db.prepare(`SELECT title FROM ${BOOKS} ORDER BY id`).all();
		db.close();
		return rows.map((row) => String(row.title));
	}

	/** Writes a book, as a person does who uses Pi. */
	write(title: string): void {
		const db = new DatabaseSync(join(this.dir, "server/store.sqlite"));
		db.exec("PRAGMA busy_timeout = 10000");
		db.prepare(`INSERT INTO ${BOOKS} (id, title, "$v") VALUES ('2', ?, 1)`).run(title);
		db.close();
	}

	/** Adds a running unit to the stand-in's systemd: `whose` it is, its name and its main process. */
	unit(whose: "--user" | "--system", name: string, main: string): void {
		writeFileSync(join(this.root, `${name}.pid`), main);
		appendFileSync(join(this.root, "listed"), `${whose} ${name}\n`);
	}

	/** Puts a program before the machine's one of its name. */
	stub(name: string, script: string): void {
		const file = join(this.root, "bin", name);
		writeFileSync(file, `#!/usr/bin/env bash\n${script}\n`);
		chmodSync(file, 0o755);
	}

	/** Waits until the unit of the update has ended, and answers what it said. */
	async unitDone(): Promise<string> {
		const unit = ["--user", "is-active", "pi-roam-update.service"];
		await until("end of the unit", async () => (await run("systemctl", unit, this.env)).code !== 0);
		return readFileSync(join(this.root, "pi-roam-update.service.journal"), "utf8");
	}

	/** The names in the folder of the copies. */
	kept(): readonly string[] {
		return existsSync(this.copies) ? readdirSync(this.copies).toSorted() : [];
	}

	async close(): Promise<void> {
		made.delete(this);
		rmSync(join(this.root, "stays"), { force: true });
		// Left by a test that failed: the unit and all it started.
		const unit = join(this.root, "pi-roam-update.service.pid");
		if (existsSync(unit)) endGroup(Number(readFileSync(unit, "utf8")));
		if (this.#isService) await run(join(this.root, "bin/stop"), [], this.env);
		else await run("pi-roam", ["stop", "--dir", this.dir], this.env);
		rmSync(this.root, { recursive: true, force: true, maxRetries: 5 });
	}
}

const DROP_IN = "config/systemd/user/pi-roam.service.d/50-pi-roam-update.conf";

/** A Pi as a service, with a book a person wrote and the `state` of the repository waiting. */
export async function waiting(state: string): Promise<{ pi: MadePi; first: string; next: string }> {
	const pi = await MadePi.make({ isService: true });
	pi.write("Middlemarch");
	return { pi, first: await pi.installed(), next: await pi.repository.publish(state) };
}

/** Starts the update and waits for its unit's end; answers what the unit said. */
export async function updated(pi: MadePi, commit: string): Promise<string> {
	const started = await pi.update([commit]);
	assert.equal(started.code, 0, started.out);
	assert.match(started.out, /It goes on by itself, as pi-roam-update\.service/);
	return pi.unitDone();
}

/** Pi runs the old state again with the data from before, and nothing of the way back is left. */
export async function isBack(pi: MadePi, first: string): Promise<void> {
	await pi.answers();
	assert.equal(await pi.installed(), first);
	assert.deepEqual(pi.books(), ["Emma", "Middlemarch"]);
	assert.ok(!existsSync(join(pi.dir, ".update-went-back")));
	assert.ok(!existsSync(join(pi.root, DROP_IN)));
	assert.deepEqual(
		pi.kept().filter((name) => /back|aside|part|lock/.test(name)),
		[],
	);
}

/** A state that does not run, why the update then says it failed, and what else its case sets up. */
type Failure = {
	readonly what: string;
	readonly state: string;
	readonly why: RegExp;
	readonly prepare?: (pi: MadePi) => void;
};

/** Declares the case of such a state: Pi runs the old one again, with its data. */
export function bringsBack({ what, state, why, prepare }: Failure): void {
	it(`brings the old one back with its data where the new commit ${what}`, SLOW, async () => {
		const { pi, first, next } = await waiting(state);
		prepare?.(pi);
		const said = await updated(pi, next);
		assert.match(said, /The update failed\. /);
		assert.match(said, why);
		assert.match(said, new RegExp(`Back: Pi runs ${first} again, with the data from before\\. The copy lies at `));
		// Pi's journal holds a sign-in link, and so does what that migration threw.
		assert.match(readFileSync(join(pi.root, "pi-roam.service.journal"), "utf8"), /sign-in/);
		assert.doesNotMatch(said, /sign-in/);
		await isBack(pi, first);
	});
}

function endGroup(group: number): void {
	try {
		process.kill(-group, "SIGKILL");
	} catch (error) {
		// Ended by itself, as it should have.
		if (!(error instanceof Error && "code" in error && error.code === "ESRCH")) throw error;
	}
}
