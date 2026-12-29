// How a loop's session gets to GitHub: gh on the session's machine is asked for the right repository, and what goes wrong
// is said to the session. gh is played by a small program on the search path; git is the real one.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, beforeEach, describe, it } from "node:test";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	type FolderPath,
	type PiRoamPrincipal,
} from "@earendil-works/pi-roam/v1";
import { type ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { MachineConnections } from "@earendil-works/pi-roam/v1/server/environments";
import { REFUSALS, USED_UP } from "../../shared/test/rate-limit.ts";
import { type Desk, lookAtGitHub } from "../github-look.ts";
import { World } from "./kit.ts";
import { loopLine, runLine } from "./rows.ts";

const tools = mkdtempSync(join(tmpdir(), "loops-look-"));
const { SHELL: shell } = process.env;
let world: World;

/** What gh does next: a line of its script. */
const gh = (does: string) => writeFileSync(join(tools, "does"), does);
/** The paths it was asked for. */
const asked = () =>
	readFileSync(join(tools, "asked"), "utf8")
		.split("\n")
		.filter((line) => line !== "");

const ISSUE = {
	number: 7,
	title: "Add a gift card",
	body: "On the last page.",
	state: "open",
	user: { login: "dana", type: "User" },
	author_association: "OWNER",
	created_at: "2026-12-01T10:00:00Z",
	updated_at: "2026-12-02T10:00:00Z",
};

before(async () => {
	writeFileSync(
		join(tools, "gh"),
		`#!/bin/sh\nfor last; do :; done\necho "$last" >> ${tools}/asked\n. ${tools}/does\n`,
	);
	writeFileSync(join(tools, "shell"), `#!/bin/sh\nPATH=${tools}:$PATH exec /bin/sh -c "$2"\n`);
	for (const file of ["gh", "shell"]) chmodSync(join(tools, file), 0o755);
	process.env.SHELL = join(tools, "shell");
	world = await World.open();
});
beforeEach(() => {
	writeFileSync(join(tools, "asked"), "");
	const [issues, permission] = [JSON.stringify([[ISSUE], [{ ...ISSUE, number: 8 }]]), '{"permission":"admin"}'];
	gh(`case "$last" in
		*permission) echo '${permission}';;
		*/issues/7) echo '${JSON.stringify(ISSUE)}';;
		*/issues?*) echo '${issues}';;
		*) echo '[[]]';;
	esac`);
});
after(async () => {
	if (shell === undefined) delete process.env.SHELL;
	else process.env.SHELL = shell;
	rmSync(tools, { recursive: true, force: true });
	assert.deepEqual(world.server.errors, []);
	await world.close();
});
/** Looks as the session of a loop that works in `folder`; without one, where new sessions start. */
async function look(what: Parameters<typeof lookAtGitHub>[1], folder?: string, host: Desk["host"] = world.server.host) {
	const { value: machines } = await world.server.host.registry(MachineConnections, context);
	const run = runLine({ workspace: world.pi, person: world.owner.person, machine: world.machine });
	const location = folder === undefined ? null : { machine: world.machine, folder: folder as FolderPath };
	const loop = loopLine({ location });
	return world.server.host.root((ctx) => lookAtGitHub({ host, machines, run, loop }, what, ctx), context);
}

/** A folder with a clone whose origin is `address`. */
function cloneOf(address: string): string {
	const folder = join(tools, "clone");
	rmSync(folder, { recursive: true, force: true });
	mkdirSync(folder);
	execFileSync("git", ["init", "-q", folder]);
	execFileSync("git", ["-C", folder, "remote", "add", "origin", address]);
	return folder;
}

describe("the loops' look at GitHub", () => {
	it("asks for the repository in the loop's folder, and puts the pages of a list together", async () => {
		const { repository, open, one } = await look({}, cloneOf("git@github.com:acme/shop.git"));
		assert.deepEqual([repository, one, open!.ours.map(({ number }) => number)], ["acme/shop", null, [7, 8]]);
		assert.ok(
			asked().every((path) => path.startsWith("repos/acme/shop/")),
			asked().join(),
		);
	});

	it("reads the one that is asked for, in the repository that is named", async () => {
		const { repository, open, one } = await look({ repository: "acme/api", number: 7 }, cloneOf("/srv/other.git"));
		assert.deepEqual([repository, open, one!.title, one!.text], ["acme/api", null, ISSUE.title, ISSUE.body]);
		assert.ok(asked().includes("repos/acme/api/issues/7"));
	});

	it("asks nobody when it doesn't know the repository, and says how to name it", async () => {
		const words = { message: /^Name the repository as owner\/name: the folder you work in is none from GitHub/ };
		await assert.rejects(look({}, cloneOf("/srv/shop.git")), words);
		await assert.rejects(look({}, tools), words, "a folder that is no clone");
		await assert.rejects(look({}), words, "no folder at all");
		assert.deepEqual(asked(), []);
	});

	it("tells what GitHub said when gh fails, and never takes that for an empty list", async () => {
		gh('echo "gh: Not Found (HTTP 404)" >&2; exit 1');
		await assert.rejects(look({ repository: "acme/gone" }), { message: "GitHub said: gh: Not Found (HTTP 404)" });
		gh("exit 4");
		await assert.rejects(look({ repository: "acme/shop", number: 7 }), { message: "GitHub said: exit code 4" });
	});

	it("has its agent wait where GitHub refuses, whichever of its questions that meets", async () => {
		const words = { message: "GitHub asks for a pause (rate limit). Wait some minutes before you ask again." };
		for (const said of REFUSALS) {
			gh(`echo '${said}' >&2; exit 1`);
			await assert.rejects(look({ repository: "acme/shop" }), words);
		}
		// Refused only at the question who may write: that makes nobody a stranger.
		for (const number of [undefined, 7]) {
			gh(`case "$last" in
				*permission) echo '${USED_UP}' >&2; exit 1;;
				*/issues/7) echo '${JSON.stringify(ISSUE)}';;
				*/issues?*) echo '${JSON.stringify([[ISSUE]])}';;
				*) echo '[[]]';;
			esac`);
			await assert.rejects(look({ repository: "acme/shop", ...(number && { number }) }), words);
		}
	});

	it("waits for a place that is made at this moment", async () => {
		let looks = 0;
		const { host: real } = world.server;
		/** Has `ctx` see its place from the third look on. */
		const early = (ctx: Ctx<PiRoamPrincipal>) => {
			const get = ctx.get.bind(ctx) as (contract: unknown, params: object) => Promise<object>;
			const later = async (contract: unknown, params: object) => {
				const ref = await get(contract, params);
				if (contract !== Things) return ref;
				const archivedOf = async (...given: readonly unknown[]) => {
					looks += 1;
					return looks < 3 ? [] : Reflect.get(ref, "archivedOf")(...given);
				};
				return new Proxy(ref, {
					get: (own, member) => (member === "archivedOf" ? archivedOf : Reflect.get(own, member, own)),
				});
			};
			return Object.defineProperty(ctx, "get", { value: later });
		};
		const host = {
			root: (fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<unknown>, own: Parameters<typeof real.root>[1]) =>
				real.root((ctx) => fn(early(ctx)), own),
		} as unknown as ServerRuntime["host"];
		const { open } = await look({ repository: "acme/shop" }, undefined, host);
		assert.equal(open!.allOurs, 2);
		assert.equal(looks, 3);
	});
});
