// The few cases of `update.sh` that run with every change: a no, one yes, and a new commit that does not run. The others
// take long and lie in `long/`: `npm run test:update` runs them.

import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { Repository, SHELF } from "./github.ts";
import { bringsBack, closeAll, MadePi, SLOW } from "./kit.ts";

afterEach(closeAll);

/** Which rights the process `pid` leaves out of a new file. */
const mask = (pid: string) => /Umask:\s+(\d+)/.exec(readFileSync(`/proc/${pid}/status`, "utf8"))?.[1];

describe("an update", () => {
	it("changes nothing on a no, nor when another commit came since the yes", SLOW, async () => {
		const pi = await MadePi.make();
		const first = await pi.installed();
		const newer = await pi.repository.publish(SHELF.newer);

		const no = await pi.update([], "n\n");
		assert.equal(no.code, 0, no.out);
		assert.match(no.out, new RegExp(`Installed: +${first}`));
		assert.match(no.out, new RegExp(`Would come: +${newer}`));
		assert.match(no.out, new RegExp(`github\\.com/souliane/pi-roam-factory/compare/${first}\\.\\.\\.${newer}`));
		assert.match(no.out, /what people wrote in Pi after the copy is lost then\.\nPi is no service of systemd: /);
		assert.match(no.out, /It can't be run from a chat\.\nUpdate to \w{7}\? \[y\/N\]/);
		assert.match(no.out, /Nothing was changed\./);

		await pi.repository.publish(SHELF.newest);
		const late = await pi.update([newer]);
		assert.equal(late.code, 1, late.out);
		assert.match(late.out, new RegExp(`That is not ${newer}, so nothing was changed`));

		assert.equal((await pi.update(["abc"])).code, 1, "too few characters to name a commit");
		assert.equal(await pi.installed(), first);
		assert.deepEqual(pi.kept(), []);

		// One more arrives while the data is copied, after the yes was already held against what would come.
		const newest = await pi.repository.publish(`${SHELF.newest}// And one more.\n`);
		const origin = `${pi.root}/github/souliane/pi-roam-factory.git`;
		const main = async (commit: string) => pi.command("git", "-C", origin, "update-ref", "refs/heads/main", commit);
		const said = await pi.command("git", "-C", origin, "rev-parse", "HEAD~1");
		await main(said.trim());
		pi.stub("cp", `/bin/cp "$@"\ngit -C ${origin} update-ref refs/heads/main ${newest}`);
		const meanwhile = await pi.update([said.trim()]);
		assert.equal(meanwhile.code, 1, meanwhile.out);
		assert.match(
			meanwhile.out,
			new RegExp(`would bring ${newest} by now, not ${said.trim()}\\. Nothing was changed\\.`),
		);
		assert.equal(await pi.installed(), first);
		assert.match(await pi.status(), /^running/);
	});

	it("takes one yes: that commit runs with the same data, others stay, and two copies are kept", SLOW, async () => {
		const pi = await MadePi.make();
		const other = new Repository(pi.root, pi.env, "acme/other");
		await other.publish(SHELF.first.replaceAll("souliane.shelf", "acme.shelf"), "acme.shelf");
		await pi.roam("plugin", "install", "git:github.com/acme/other", "--yes");
		await other.publish(SHELF.newer.replaceAll("souliane.shelf", "acme.shelf"), "acme.shelf");
		const others = async () => (await pi.sources()).find(({ label }) => label.includes("acme"))?.running;
		const othersBefore = await others();
		for (const old of ["20000101-000000", "20000102-000000"]) mkdirSync(join(pi.copies, old), { recursive: true });
		pi.write("Middlemarch");
		const newer = await pi.repository.publish(SHELF.newer);

		const yes = await pi.update([], "y\n");
		assert.equal(yes.code, 0, yes.out);
		assert.match(yes.out, new RegExp(`Updated: Pi runs ${newer}`));
		assert.doesNotMatch(yes.out, /sign-in/);
		assert.equal(await pi.installed(), newer);
		assert.deepEqual(await others(), othersBefore);
		assert.deepEqual(pi.books(), ["Emma", "Middlemarch"]);
		// For its owner alone, and the Pi that was started again keeps the shell's own way with new files.
		assert.equal(statSync(pi.copies).mode.toString(8).slice(-3), "700");
		const server = /pid +(\d+)/.exec(await pi.status())?.[1];
		assert.equal(mask(server ?? ""), mask(String(process.pid)));
		const copies = pi.kept().filter((name) => /^\d/.test(name));
		assert.equal(copies.length, 2);
		assert.equal(copies[0], "20000102-000000");
		assert.ok(existsSync(join(pi.copies, copies[1] ?? "", "server/store.sqlite")));

		const again = await pi.update();
		assert.match(again.out, new RegExp(`^The last update:\n(.*\n)*Updated: Pi runs ${newer}`));
		assert.match(again.out, new RegExp(`Nothing newer: Pi runs ${newer}\\.`));
		assert.match((await pi.update([newer.slice(0, 12)])).out, new RegExp(`Pi runs ${newer} already\\.`));
	});
});

describe("an update of a Pi that is a service", () => {
	bringsBack({ what: "has a migration that throws", state: SHELF.unopenable, why: /Its data did not open\./ });
});
