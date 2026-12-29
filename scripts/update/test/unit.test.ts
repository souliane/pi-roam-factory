// `update.sh` where Pi is a service of systemd, a stand-in's: the update as a unit of its own, and a new state that does
// not run.

import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { run, SHELF } from "./github.ts";
import { closeAll, isBack, type MadePi, PI_ROAM, SCRIPT, SLOW, updated, waiting } from "./kit.ts";

afterEach(closeAll);

/** `pi-roam`, but for an update, which fails. */
const noUpdate = (pi: MadePi) =>
	pi.stub(
		"pi-roam",
		`[ "$1 $2" != "plugin update" ] || { echo "pi-roam: it could not be installed" >&2; exit 1; }
exec ${PI_ROAM}/pi-roam "$@"`,
	);

/** A journal that hears nothing of the Pi started from now on. */
const silence = (pi: MadePi) => writeFileSync(join(pi.root, "silent"), "");

const FAILURES = [
	{ what: "can't be built", state: SHELF.unbuildable, why: /Not loaded: souliane\.shelf\.\n(.*\n)*.*server\.ts:\d+:/ },
	{ what: "has a migration that throws", state: SHELF.unopenable, why: /Its data did not open\./ },
	{
		what: "can't be installed",
		state: SHELF.newer,
		prepare: noUpdate,
		why: /Pi does not run \w{40} of this repository, but \w{40}\.\n {2}pi-roam: it could not be installed/,
	},
	{
		what: "leaves Pi's log without a line",
		state: SHELF.newer,
		prepare: silence,
		why: /Pi's log has no line since the start, so nothing says that its data opened\./,
	},
];

describe("an update of a Pi that is a service", () => {
	it("runs as a unit of its own, which a terminal follows, and the next call tells of it", SLOW, async () => {
		const { pi, next } = await waiting(SHELF.newer);
		// With a terminal to write to.
		const followed = await run("script", ["-qec", `bash ${SCRIPT} ${next}`, "/dev/null"], pi.env);
		assert.equal(followed.code, 0, followed.out);
		assert.match(followed.out, new RegExp(`It goes on by itself[\\s\\S]*Updated: Pi runs ${next}`));
		const said = await pi.unitDone();
		assert.doesNotMatch(said + followed.out, /sign-in/);
		assert.equal(await pi.installed(), next);
		assert.deepEqual(pi.books(), ["Emma", "Middlemarch"]);
		assert.match((await pi.update()).out, new RegExp(`^The last update:\n(.*\n)*Updated: Pi runs ${next}`));
		assert.doesNotMatch((await pi.update([next])).out, /The last update/);
	});

	for (const { what, state, why, prepare } of FAILURES)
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

	it("reads the log file, not the journal, where the service runs `pi-roam start`", SLOW, async () => {
		const { pi, first, next } = await waiting(SHELF.unopenable);
		writeFileSync(join(pi.root, "forks"), "");
		await pi.command("systemctl", "--user", "stop", "pi-roam.service");
		await pi.command("systemctl", "--user", "start", "pi-roam.service");
		await pi.answers();
		assert.match(await pi.status(), /supervisor +\d+/);
		assert.match(await updated(pi, next), /The update failed\. Its data did not open\./);
		await isBack(pi, first);
	});

	it("keeps the copy it just made, and goes back with it, where older ones have later names", SLOW, async () => {
		const { pi, first, next } = await waiting(SHELF.unopenable);
		// A name is the local time, so after a clock that was set back the older copies sort last.
		for (const old of ["29990101-000000", "29990102-000000"]) mkdirSync(join(pi.copies, old), { recursive: true });
		assert.match(await updated(pi, next), /Back: Pi runs/);
		await isBack(pi, first);
		const [copy = "", ...older] = pi.kept().filter((name) => /^\d/.test(name));
		assert.ok(existsSync(join(pi.copies, copy, "server/store.sqlite")));
		assert.deepEqual(older, ["29990102-000000"]);
	});

	it("leaves a Pi that the whole system's systemd runs alone", SLOW, async () => {
		const { pi, first, next } = await waiting(SHELF.newer);
		writeFileSync(join(pi.root, "system"), "");
		const refused = await pi.update([next]);
		assert.equal(refused.code, 1, refused.out);
		assert.match(refused.out, /Pi is a service of the whole system, .* update it by hand\./);
		assert.equal(await pi.installed(), first);
		assert.deepEqual(pi.kept(), []);
	});
});
