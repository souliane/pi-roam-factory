// `update.sh` where Pi is no service: when it does nothing, and what gets in its way.

import assert from "node:assert/strict";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { Repository, run, SHELF } from "../github.ts";
import { closeAll, MadePi, PI_ROAM, SLOW, SOURCE, until } from "../kit.ts";

afterEach(closeAll);

describe("an update", () => {
	it("goes on where Pi's log ends in an empty line, as after a look for new commits that failed", SLOW, async () => {
		const pi = await MadePi.make();
		const other = new Repository(pi.root, pi.env, "acme/other");
		await other.publish(SHELF.first.replaceAll("souliane.shelf", "acme.shelf"), "acme.shelf");
		await pi.roam("plugin", "install", "git:github.com/acme/other", "--yes");
		rmSync(join(pi.root, "github/acme/other.git"), { recursive: true });
		await pi.roam("plugin", "check-updates");
		assert.match(readFileSync(join(pi.dir, "logs/server.log"), "utf8"), /\n\n$/);
		const newer = await pi.repository.publish(SHELF.newer);

		const said = await pi.update([newer]);
		assert.equal(said.code, 0, said.out);
		assert.equal(await pi.installed(), newer);
	});

	it("takes no unit that is only above Pi for Pi's service", SLOW, async () => {
		const pi = await MadePi.make();
		await pi.repository.publish(SHELF.newer);
		const pidOf = async (name: string) => new RegExp(`${name} +(\\d+)`).exec(await pi.status())?.[1] ?? "";
		const group = (path: string) =>
			writeFileSync(join(pi.root, "cgroup"), `0::/user.slice/user-1000.slice/${path}\n`);
		const asksAsNoService = async () => {
			const said = await pi.update([], "n\n");
			assert.equal(said.code, 0, said.out);
			assert.match(said.out, /Pi is no service of systemd: /);
		};

		// Started by `pi-roam` on a desktop, Pi has the user's systemd above it, a service of the whole system.
		pi.unit("--system", "user@1000.service", await pidOf("supervisor"));
		await asksAsNoService();
		group("user@1000.service");
		await asksAsNoService();

		// In the foreground of a terminal that is a unit, and gives what runs in it no control group of its own.
		await pi.roam("stop");
		const server = run("script", ["-qec", `pi-roam server --dir ${pi.dir} --port 0`, "/dev/null"], pi.env);
		await pi.answers();
		const above = /PPid:\s+(\d+)/.exec(readFileSync(`/proc/${await pidOf("pid")}/status`, "utf8"))?.[1] ?? "";
		pi.unit("--user", "gnome-terminal-server.service", above);
		group("user@1000.service/app.slice/gnome-terminal-server.service");
		await asksAsNoService();
		await pi.roam("stop");
		await server;
	});

	it("leaves a certain commit where it is, and says how to leave it", SLOW, async () => {
		const pi = await MadePi.make();
		const first = await pi.installed();
		await pi.roam("plugin", "remove", SOURCE);
		await pi.roam("plugin", "install", `${SOURCE}@${first}`, "--yes");
		await pi.repository.publish(SHELF.newer);

		const stays = await pi.update([], "y\n");
		assert.equal(stays.code, 1, stays.out);
		assert.match(stays.out, /You installed a certain commit or tag .*remove the source on Pi's Plugins page/);
		assert.equal(await pi.installed(), first);
		assert.deepEqual(pi.kept(), []);
	});

	it("does nothing a second time while one is at work", SLOW, async () => {
		const pi = await MadePi.make();
		const newer = await pi.repository.publish(SHELF.newer);
		// The copy waits until the test says so.
		pi.stub("cp", `while [ ! -e ${pi.root}/go ]; do sleep 0.1; done\nexec /bin/cp "$@"`);
		const first = pi.update([newer]);
		await until("update that copies", async () => (await pi.status()).startsWith("not running"));

		const second = await pi.update([newer]);
		assert.equal(second.code, 1, second.out);
		assert.match(second.out, /An update is at work already, so nothing is done\./);

		pi.stub("go-now", `touch ${pi.root}/go`);
		await pi.command("go-now");
		assert.equal((await first).code, 0, (await first).out);
		assert.equal(await pi.installed(), newer);
	});

	it("starts Pi once more when the copy fails and Pi does not start at once", SLOW, async () => {
		const pi = await MadePi.make();
		const first = await pi.installed();
		const newer = await pi.repository.publish(SHELF.newer);
		pi.stub("cp", `[[ $3 != *.part ]] || exit 1\nexec /bin/cp "$@"`);
		// The first start is refused, with a sign-in link in what it says.
		pi.stub(
			"pi-roam",
			`if [ "$1" = start ] && [ ! -e ${pi.root}/refused ]; then
	touch ${pi.root}/refused
	printf 'pi-roam: the port is taken\\nOpen http://127.0.0.1:1/_pi-roam/sign-in/owner/#not-for-eyes\\n' >&2
	exit 1
fi
exec ${PI_ROAM}/pi-roam "$@"`,
		);

		const said = await pi.update([newer]);
		assert.equal(said.code, 1, said.out);
		assert.match(said.out, /\n {2}pi-roam: the port is taken\nPi did not start\.\nNothing was changed\./);
		assert.doesNotMatch(said.out, /sign-in/);
		assert.match(await pi.status(), /^running/);
		assert.equal(await pi.installed(), first);
	});

	it("starts Pi again when its shell is ended while it copies, or the next call does", SLOW, async () => {
		const pi = await MadePi.make();
		const first = await pi.installed();
		const newer = await pi.repository.publish(SHELF.newer);
		// Sends a signal to the script, whose number the lock holds, halfway through the copy.
		const cut = (signal: string) =>
			pi.stub("cp", `/bin/cp "$@"\nkill -${signal} "$(readlink ${pi.copies}/lock)"\nsleep 1`);

		cut("TERM");
		const ended = await pi.update([newer]);
		assert.notEqual(ended.code, 0);
		assert.match(ended.out, /cut off before anything changed\./);
		assert.match(await pi.status(), /^running/);

		cut("KILL");
		await pi.update([newer]);
		assert.match(await pi.status(), /^not running/);
		const next = await pi.update([], "n\n");
		assert.match(next.out, /^The last update:\n(.*\n)*The update was cut off before anything changed\./);
		assert.match(await pi.status(), /^running/);
		assert.equal(await pi.installed(), first);
		assert.deepEqual(
			pi.kept().filter((name) => name.endsWith(".part")),
			[],
		);
	});
});
