// `update.sh` run by an agent in a session of Pi itself: a real server in this process, with a real session worker and a
// scripted model. Where Pi is a service, the stand-in systemd asks this file to stop and start the server.

import assert from "node:assert/strict";
import { appendFileSync, cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context, sessionOf, uuidv7 } from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	callAnswer,
	ids,
	owner,
	type PagePerson,
	TEST_MODEL_PROVIDER,
	type TestServer,
	testModelProvider,
	testServer,
} from "@earendil-works/pi-roam/v1/testing";
import { Repository, run, SHELF } from "../github.ts";
import { environment, SCRIPT, SLOW, SOURCE, SYSTEMD, until } from "../kit.ts";

const root = mkdtempSync(join(tmpdir(), "update-chat-"));
// The server, its workers and what their agents run get this process's environment.
Object.assign(process.env, environment(root), { PI_ROAM_UPDATE_IDLE: "3" });
cpSync(SYSTEMD, join(root, "bin"), { recursive: true });
// The stand-in's start and stop ask this process, and wait until it has done it.
for (const what of ["start", "stop"]) {
	const script = `#!/usr/bin/env bash\ntouch ${root}/${what}.asked\nwhile [ -e ${root}/${what}.asked ]; do sleep 0.1; done\n`;
	writeFileSync(join(root, "bin", what), script, { mode: 0o755 });
}

const repository = new Repository(root, process.env, "souliane/pi-roam-factory");
// A server that was only stopped leaves its temporary folder, and the next one on its data makes another.
const folders = new Set([root]);
let server: TestServer;
let person: PagePerson;

async function start(dataDir?: string): Promise<void> {
	const options = { plugins: [TEST_MODEL_PROVIDER], ...(dataDir === undefined ? {} : { dataDir }) };
	server = await testServer(options, context);
	folders.add(dirname(server.home));
	appendFileSync(join(root, "pi-roam.service.journal"), `${Date.now() / 1000} Pi started\n`);
}

const roam = (...args: string[]) => run("pi-roam", [...args, "--dir", server.dataDir], process.env);
const installed = async (): Promise<string> =>
	JSON.parse((await roam("plugin", "sources", "--json")).out).sources[0].running.commit;

/** A session whose agent runs each of `commands` in turn, told to go. */
async function chat(...commands: readonly string[]): Promise<void> {
	const workspace = await server.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
	const script = [...commands.map((command) => callAnswer("bash", { command })), "Done."];
	const provider = await testModelProvider(server, { workspace, by: person, script }, context);
	const input = { model: { provider, model: ids.model("faux-1"), thinking: "off" as const } };
	const by = { kind: "person" as const, person: person.person };
	await server.host.root(async (ctx) => {
		const spec = { workspace, name: "Errands", input, by };
		const made = await makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, spec, ctx);
		const control = await ctx.get(SessionControl, { session: sessionOf(made.workspace) });
		await control.send({ text: "Go.", author: { ...by, name: "Ada" }, requestId: uuidv7() }, ctx);
	}, context);
}

before(async () => {
	await repository.publish(SHELF.first);
	await start();
	folders.add(dirname(server.dataDir));
	person = await owner(server, context);
	await roam("plugin", "install", SOURCE, "--yes");
});
after(async () => {
	await server?.close(context);
	for (const folder of folders) rmSync(folder, { recursive: true, force: true, maxRetries: 5 });
});

/** What the file `name` of this test holds once `text` is in it. */
async function written(name: string, text: string): Promise<string> {
	const file = join(root, name);
	await until(`"${text}" in ${name}`, () => existsSync(file) && readFileSync(file, "utf8").includes(text));
	return readFileSync(file, "utf8");
}

/** Does what the stand-in's `what` asked for. */
async function asked(what: "start" | "stop", act: () => Promise<void>): Promise<void> {
	const file = join(root, `${what}.asked`);
	await until(`a ${what} asked for`, () => existsSync(file));
	await act();
	rmSync(file);
}

describe("a chat of Pi itself", () => {
	it("is told that it can't run it where Pi is no service", SLOW, async () => {
		const first = await installed();
		const newer = await repository.publish(SHELF.newer);
		await chat(`PI_ROAM_DIR=${server.dataDir} bash ${SCRIPT} ${newer} > ${root}/refused; true`);
		await written("refused", "Pi is no service of systemd, so this can't be run from a chat");
		assert.equal(await installed(), first);
		assert.ok(!existsSync(`${server.dataDir}.update-copies`));
	});

	it("is cut off when Pi stops, the update goes through, and the next call says what came of it", SLOW, async () => {
		const newer = await repository.publish(SHELF.newest);
		const script = `PI_ROAM_DIR=${server.dataDir} PI_ROAM_SERVICE=pi-roam bash ${SCRIPT}`;
		// First a look, as the person asks from their phone, then the yes. The agent works on afterwards, so it is still
		// at work when the wait is over.
		await chat(`${script} > ${root}/looked`, `${script} ${newer} > ${root}/started`, "sleep 100");
		await written("started", "It goes on by itself, as pi-roam-update.service");
		const looked = readFileSync(join(root, "looked"), "utf8");
		assert.match(looked, new RegExp(`Would come: +${newer}`));
		assert.match(looked, new RegExp(`Nothing was changed\\. For exactly this, later: .*update\\.sh ${newer}`));
		assert.doesNotMatch(looked, /can't be run from a chat/);

		// Once for the copy, once to start with the new state.
		for (let time = 0; time < 2; time++) {
			await asked("stop", () => server.stop(context));
			await asked("start", () => start(server.dataDir));
		}
		const unit = ["--user", "is-active", "pi-roam-update.service"];
		await until("end of the unit", async () => (await run("systemctl", unit, process.env)).code !== 0);

		const next = await run("bash", ["-c", script], process.env);
		assert.match(next.out, /Waiting until no agent is at work \(sessions at work now: 1\)\./);
		assert.match(next.out, /Sessions still at work: 1\. They go on after the start\./);
		assert.match(next.out, new RegExp(`Updated: Pi runs ${newer}`));
		assert.equal(await installed(), newer);
	});
});
