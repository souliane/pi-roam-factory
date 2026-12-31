// How long a command of a session may take, and that none waits for GitHub: an agent that waits holds a place for nothing.

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { resultsOf, type Step } from "../../shared/test/pi-world.ts";
import { endedBy, limitFor, waitsForGitHub } from "../time-limit-hook.ts";
import { issue, nothing, start, World } from "./kit.ts";

describe("a shell command that waits for GitHub", () => {
	for (const command of [
		"gh pr checks 12 --watch",
		"timeout 3500 gh pr checks 12 --watch --interval 60",
		"gh pr checks 12 \\\n  --watch",
		"gh run watch 5150 --exit-status",
		"GH_PAGER=cat gh pr checks 12 --fail-fast --watch | tail -5",
		"watch -n 30 gh pr checks 12",
		'for i in $(seq 56); do out=$(gh pr checks 12); echo "$out" | grep -q pending || break; sleep 30; done; echo "$out"',
		"timeout 900 bash -c 'for i in $(seq 28); do gh run view 5 --json status; sleep 30; done'",
		"while true; do for r in 5 6; do gh run view $r; done; sleep 60; done",
		"until gh pr checks 12; do\n\tsleep $PAUSE\ndone",
		"while ! curl -s https://api.github.com/repos/acme/shop/commits/main/status | grep success; do sleep 20; done",
		"git push; sleep 300; gh pr checks 12",
		"sleep 5m && gh pr checks 12",
		"sleep 600; git fetch; gh pr checks 12",
		"timeout 3000 gh pr checks 126 --watch --interval 60 > x.log 2>&1",
		"while gh pr checks 1 | grep -q pending; do sleep 20; done",
		"while :; do curl -s https://api.github.com/repos/a/b/commits/x/status; sleep 30; done",
		'while true; do echo "$(gh pr checks 1)"; sleep 30; done',
		"sleep 300; out=$(gh pr checks 12)",
		"sleep 10m; curl -s https://api.github.com/repos/acme/shop/commits/main/status",
		// `gh` is told by its name, whatever sign or quote stands before it.
		"sleep 300;gh pr checks 12",
		"sleep 600|gh pr checks 12",
		"echo x|gh pr checks 12 --watch",
		"{gh run watch 5;}",
		"'gh' pr checks 12 --watch",
		"git push&&gh run watch 5",
		"bash -c 'gh run watch 5'",
		'eval "gh pr checks 12 --watch"',
		"(watch -n 30 gh pr checks 12)",
		"watch -n 30 'gh pr checks 12'",
		"watch curl -s https://api.github.com/repos/acme/shop/commits/main/status",
		"bash <<'EOF'\nuntil gh pr checks 1; do sleep 9; done\nEOF",
		"cat <<'EOF' | bash\ngh run watch 5\nEOF",
		// `watch` needs no option and no quote before what it runs.
		"watch gh pr checks 12",
		"watch\tgh run view 5",
		"git push && watch gh pr checks 12",
		"git push;watch gh pr checks 12",
		"timeout 2700 watch gh pr checks 12",
		"env watch gh pr checks 12",
		"(watch gh pr checks 12)",
		"bash -c 'watch gh pr checks 12'",
		'sh -c "watch gh pr checks 12"',
		"watch -n 30 'echo $(gh pr checks 12)'",
		"watch -n 30 '(gh pr checks 12)'",
		"watch -n 30 'echo `gh pr checks 12`'",
		// Other ways to hand a shell what it runs.
		"bash -l -c 'gh run watch 5'",
		"bash -x -c 'gh run watch 5'",
		"bash --norc -c 'gh run watch 5'",
		"bash -c $'gh run watch 5'",
		"bash <<< 'gh run watch 5'",
		"zsh -c 'gh run watch 5'",
		"su x -c 'gh run watch 5'",
		"runuser x -c 'gh run watch 5'",
		"script -qc 'gh run watch 5' /dev/null",
		"flock /tmp/lock -c 'gh run watch 5'",
		"ssh host 'gh run watch 5'",
		"su -c 'gh run watch 5'",
		"sh -c -- 'gh run watch 5'",
		"trap 'gh run watch 5' EXIT",
		"parallel 'gh run watch {}' ::: 5",
		"nix-shell --run 'gh run watch 5'",
		"true||gh run watch 5",
		"\\gh run watch 5",
		"case $CI in yes)gh run watch 5;; esac",
		// What is only written is told by the word before it, such as `echo` or `grep`, and a message of git has none.
		"git stash push -m 'gh run watch'",
		// They wait for something else: what a loop or a pause is for isn't read. Each part goes through by itself.
		"sleep 120; npm test; gh pr view 12",
		"for i in 1 2 3; do curl -s localhost:8000 && break; sleep 5; done; gh pr view 12",
		"gh pr view 12; until pg_isready; do sleep 1; done",
	])
		it(`is refused: ${command}`, () => assert.equal(waitsForGitHub(command), true));

	for (const command of [
		"gh pr checks 12",
		"git push origin HEAD:factory/7; sleep 30; gh pr view 12 --json headRefOid",
		"gh run list --json databaseId --jq '.[].databaseId' | while read id; do gh run view $id; done",
		"gh run list --limit 3 | while IFS=$'\\t' read -r a b; do echo $a; done",
		"npm test -- --watch=false; gh pr view 12",
		"sleep 600",
		"echo 'gh pr checks --watch is refused' >> notes.md",
		"npm start & sleep 90; curl localhost:3000 && gh pr view 4",
		"gh issue list --search 'sleep 300'",
		"sleep 120; npm test; git log | grep gh",
		"cat <<'X' > a.sh\nuntil gh pr checks 1; do sleep 9; done\nX",
		'grep -rn "gh run watch" docs',
		"grep -rnE 'until|gh run watch' docs",
		"grep -rn 'for each' src; ls high; echo done",
		// These do wait: without a pause, or with short ones that aren't added up. Their time limit ends them.
		'until [ "$(gh run view 5 --json status --jq .status)" = completed ]; do :; done',
		"sleep 40; date; sleep 40; s=$(timeout 60 gh pr checks 12 2>&1)",
	])
		it(`goes through: ${command}`, () => assert.equal(waitsForGitHub(command), false));

	it("reads a long command without delay", () => {
		const long = `gh pr view 1 && python3 - <<'EOF'\n${"# for a while, sleep 5 and retry\n".repeat(1000)}EOF`;
		const began = performance.now();
		assert.equal(waitsForGitHub(long), false);
		assert.ok(performance.now() - began < 2000);
	});
});

describe("the time limit of a shell command", () => {
	it("is 15 minutes where none is named, what is named else, and 45 minutes at most", () => {
		assert.equal(limitFor("npm test", undefined), 900);
		assert.equal(limitFor("npm test", 0), 900);
		assert.equal(limitFor("npm test", 60), 60);
		assert.equal(limitFor("npm test", 2400), 2400);
		assert.equal(limitFor("npm test", 7200), 2700);
	});

	it("goes by those that stand in the command where the call names none", () => {
		assert.equal(limitFor("timeout 60 git fetch; timeout -k 5 1800 npm test", undefined), 1860);
		assert.equal(limitFor("timeout 600 a && timeout 600 b && timeout 600 c", undefined), 1800);
		assert.equal(limitFor("timeout 40m npm test", undefined), 2400);
		assert.equal(limitFor("timeout 2h npm test", undefined), 2700);
		assert.equal(limitFor("timeout 60 npm test", undefined), 900);
		assert.equal(limitFor("timeout 1800 npm test", 100), 100);
	});

	it("is named to whoever ran into it, with the longest there is", () => {
		assert.match(endedBy(900), /a limit of 900 seconds.*`timeout` of up to 2700 seconds/);
		assert.match(endedBy(2700), /after 45 minutes at most/);
	});
});

describe("the agent of a session", () => {
	let world: World;
	beforeEach(async () => {
		world = await World.open();
	});
	afterEach(async () => {
		assert.deepEqual(world?.server.errors, []);
		await world?.close();
	});

	it("hears why its command wasn't run, or was ended, and goes on", async () => {
		const bash = (input: object): Step => ({ tool: "bash", input: input as never });
		const nested = 'return await tools.bash({ command: "gh run watch 5" });';
		const factory = await world.factory([
			bash({ command: "gh pr checks 12 --watch" }),
			{ tool: "codemode", input: { code: nested } },
			bash({ command: "echo begun; sleep 30", timeout: 1 }),
			bash({ command: "echo fine" }),
			"Done.",
		]);
		const item = issue();
		world.says(
			{ answer: { ...nothing, items: [item], actions: [start(item, { folder: world.clones })] } },
			{ answer: { ...nothing, items: [{ ...item, state: "proposed" }] } },
		);
		await world.only(factory, "code");
		const [line] = await world.board(factory, "its session", ([row]) => (row?.building ?? null) !== null);
		const said = resultsOf(await world.transcript(line!.building!, "all four", (now) => resultsOf(now).length === 4));

		assert.match(said[0]!, /it waits for GitHub\..*If your work is done and tested, hand it in\./);
		assert.match(said[1]!, /it waits for GitHub\./, "also out of a script");
		assert.match(said[2]!, /begun[\s\S]*timed out after 1 seconds[\s\S]*a limit of 1 seconds.*up to 2700 seconds/);
		assert.match(said[3]!, /fine/);
	});
});
