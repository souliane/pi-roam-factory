// `update.sh` where Pi is a service of systemd, a stand-in's, and something cuts the run off: a kill, a restart of the
// machine, a full disk, a Pi that doesn't stop.

import assert from "node:assert/strict";
import { existsSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { SHELF } from "../github.ts";
import { closeAll, isBack, type MadePi, PI_ROAM, SLOW, updated, waiting } from "../kit.ts";

afterEach(closeAll);

/** `program`, which kills the update's script, once, right after it did what `when` names. */
function killAfter(pi: MadePi, program: "cp" | "pi-roam", when: string): void {
	const real = program === "cp" ? "/bin/cp" : `${PI_ROAM}/pi-roam`;
	const cut = `${pi.root}/cut`;
	const kill = `touch ${cut}; kill -9 "$(readlink ${pi.copies}/lock)"`;
	// `exec` otherwise: the stand-in's `pi-roam server` is the service's main process, which a stop ends.
	pi.stub(program, `if ${when} && [ ! -e ${cut} ]; then ${real} "$@"; ${kill}; exit; fi\nexec ${real} "$@"`);
}

/** An `mv` that can't swap two folders in one step, and does `then` when the copy is about to move into place. */
function mvInTwo(pi: MadePi, then: string): void {
	pi.stub(
		"mv",
		`[ "$1" != --exchange ] || { echo "mv: unrecognized option" >&2; exit 1; }
if [ "$1" = ${pi.copies}/back ] && [ ! -e ${pi.root}/cut ]; then
	touch ${pi.root}/cut
	${then}
fi
exec /bin/mv "$@"`,
	);
}

/** An `mv` that swaps two folders also where the machine's one can't. */
function mvThatSwaps(pi: MadePi): void {
	pi.stub(
		"mv",
		`[ "$1" != --exchange ] || { /bin/mv "$3" "$3.other" && /bin/mv "$4" "$3" && /bin/mv "$3.other" "$4"; exit; }
exec /bin/mv "$@"`,
	);
}

/** An `rm` cut off while the way back clears up: what it names before the new state's data is gone, of that a part. */
function rmCutOff(pi: MadePi): void {
	pi.stub(
		"rm",
		`if [[ "$* " == *" ${pi.copies}/back "* ]] && [ -e ${pi.dir}/.update-went-back ] && [ ! -e ${pi.root}/cut ]; then
	touch ${pi.root}/cut
	for each in "\${@:2}"; do
		[ "$each" != ${pi.copies}/back ] || break
		/bin/rm -rf "$each"
	done
	/bin/rm -rf ${pi.copies}/back/server
	kill -9 "$(readlink ${pi.copies}/lock)"
	exit 1
fi
exec /bin/rm "$@"`,
	);
}

const KILLED = [
	{
		when: "for the copy",
		state: SHELF.newer,
		program: "cp",
		after: "[[ $3 == *.part ]]",
		said: /The update was cut off before anything changed\./,
	},
	{
		when: "between the new state and the look",
		state: SHELF.unopenable,
		program: "pi-roam",
		after: '[ "$1 $2" = "plugin update" ]',
		said: /cut off after it had begun, so what runs now is looked at\.\nThe update failed\. Its data did not open\./,
	},
	{
		when: "on the way back",
		state: SHELF.unopenable,
		program: "cp",
		after: "[[ $3 == */back ]]",
		said: /The update failed\.(.*\n)*Back: Pi runs/,
	},
] as const;

describe("an update that is cut off", () => {
	for (const { when, state, program, after: done, said } of KILLED)
		it(`leaves Pi running with its data when its script is killed ${when}`, SLOW, async () => {
			const { pi, first, next } = await waiting(state);
			killAfter(pi, program, done);
			assert.match(await updated(pi, next), said);
			assert.ok(existsSync(join(pi.root, "cut")));
			await isBack(pi, first);
		});

	it("gives Pi its data back when the script is killed between the two moves of the way back", SLOW, async () => {
		const { pi, first, next } = await waiting(SHELF.unopenable);
		mvInTwo(pi, `kill -9 "$(readlink ${pi.copies}/lock)"; exit 1`);
		const said = await updated(pi, next);
		assert.ok(existsSync(join(pi.root, "cut")), said);
		assert.match(said, /Back: Pi runs/);
		await isBack(pi, first);
	});

	it("keeps the data from before when its script is killed while the way back clears up", SLOW, async () => {
		const { pi, first, next } = await waiting(SHELF.unopenable);
		mvThatSwaps(pi);
		rmCutOff(pi);
		const said = await updated(pi, next);
		assert.ok(existsSync(join(pi.root, "cut")), said);
		assert.match(said, /Back: Pi runs/);
		await isBack(pi, first);
	});

	it("finishes the second move before Pi starts when the machine restarts between the two", SLOW, async () => {
		const { pi, first, next } = await waiting(SHELF.unopenable);
		// Ends the whole unit, as a machine that goes down does: nothing of it runs afterwards.
		mvInTwo(pi, `kill -9 -- "-$(ps -o pgid= -p $$ | tr -d ' ')"`);
		await updated(pi, next);
		assert.ok(!existsSync(pi.dir), "the data is not in its place");

		await pi.command("systemctl", "--user", "start", "pi-roam.service");
		await pi.answers();
		assert.deepEqual(pi.books(), ["Emma", "Middlemarch"]);
		const told = await pi.update([], "n\n");
		assert.match(told.out, new RegExp(`^The last update:\n(.*\n)*Back: Pi runs ${first} again`));
		await isBack(pi, first);
	});

	it("copies nothing from a Pi that does not stop", SLOW, async () => {
		const { pi, first, next } = await waiting(SHELF.newer);
		writeFileSync(join(pi.root, "stays"), "");
		const said = await updated(pi, next);
		assert.match(said, /Pi did not stop, so nothing was copied\.\nNothing was changed\./);
		assert.deepEqual(
			pi.kept().filter((name) => /^\d/.test(name)),
			[],
		);
		rmSync(join(pi.root, "stays"));
		await isBack(pi, first);
	});

	it("leaves Pi on the old state and no half copy when the disk is full", SLOW, async () => {
		const { pi, first, next } = await waiting(SHELF.newer);
		pi.stub(
			"cp",
			`[[ $3 != *.part ]] || { mkdir "$3"; echo half > "$3/half"; echo "cp: No space left on device" >&2; exit 1; }
exec /bin/cp "$@"`,
		);
		const said = await updated(pi, next);
		assert.match(said, /The copy failed: is the disk full.*\n {2}cp: No space left on device\nNothing was changed\./);
		assert.deepEqual(
			pi.kept().filter((name) => /^\d/.test(name)),
			[],
		);
		await isBack(pi, first);
	});

	it("tries no more when the way back fails too, and says that the data is safe", SLOW, async () => {
		const { pi, next } = await waiting(SHELF.unopenable);
		pi.stub("cp", `[[ $3 != ${pi.copies}/back ]] || exit 1\nexec /bin/cp "$@"`);
		const said = await updated(pi, next);
		assert.match(said, /Going back failed: .* Nothing more is tried\. Your data from before is safe at /);
		await pi.answers();
		assert.equal(await pi.installed(), next);
		const [copy = ""] = pi.kept().filter((name) => /^\d/.test(name));
		assert.ok(existsSync(join(pi.copies, copy, "server/store.sqlite")));
		assert.ok(!existsSync(join(pi.copies, "back")));
	});
});
