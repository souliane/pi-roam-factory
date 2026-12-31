// On which processors a command of a session runs: the line before it, run by a real shell against tools that play the
// machine, and on the machine itself, and what the gates make of it when a call goes through the hooks again.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { noStrangers } from "../../loops/worker.ts";
import { bare, processorsHook } from "../../shared/fence/processors.ts";
import { onlyThese, onlyTools } from "../../shared/fence/tools.ts";
import { advicePart } from "../advice-worker.ts";
import type { Start } from "../engine/shapes.ts";
import { namesHook } from "../names-hook.ts";
import { readOnlyHook } from "../read-only-hook.ts";
import { timeLimitHook } from "../time-limit-hook.ts";
import { issue, nothing, resultsOf, SHOP, start, World } from "./kit.ts";

type Call = { readonly name: string; readonly arguments: Readonly<Record<string, unknown>> };
type Said = { readonly block?: string; readonly arguments?: Call["arguments"] } | undefined;
type Hook = { readonly handlers: object };

/** What `hook` says of `call`. */
function asked(hook: Hook, call: Call): Promise<Said> {
	const { beforeTool } = hook.handlers as { readonly beforeTool: (call: Call) => Promise<Said> };
	return beforeTool(call);
}

/** `command` as the hook gives it back. */
async function withLook(command: string): Promise<string> {
	const said = await asked(processorsHook, { name: "bash", arguments: { command } });
	return String(said?.arguments?.command);
}

/** The call after all `hooks`, one after the other, or why one refused it: as the harness goes through them. */
async function through(hooks: readonly Hook[], call: Call): Promise<Call | string> {
	let now = call;
	for (const hook of hooks) {
		const said = await asked(hook, now);
		if (said?.block !== undefined) return said.block;
		now = { ...now, arguments: said?.arguments ?? now.arguments };
	}
	return now;
}

/** The environment of a shell that no command above it has looked for. */
function env(change: Readonly<Record<string, string>> = {}): NodeJS.ProcessEnv {
	const { CPUS_SHARED: _, ...rest } = process.env;
	return { ...rest, ...change };
}

function shell(script: string, change: Readonly<Record<string, string>> = {}, program = ["sh", "-c"]) {
	const [first = "sh", ...options] = program;
	return spawnSync(first, [...options, script], { env: env(change), encoding: "utf8", timeout: 30_000 });
}

describe("the line before a command", () => {
	it("goes before every shell command, also one out of a script, and before nothing else", async () => {
		const command = "npm test";
		assert.match(await withLook(command), /^# on free processors: npm test\nif \[ .*; fi\nnpm test$/s);
		assert.equal(await asked(processorsHook, { name: "read", arguments: { command } }), undefined);
		assert.equal(await asked(processorsHook, { name: "bash", arguments: {} }), undefined);
	});

	it("is there once, however often the call goes through the hooks", async () => {
		const once = await withLook("npm test");
		assert.equal(await asked(processorsHook, { name: "bash", arguments: { command: once } }), undefined);
		const behind = `export PORT='1'\n${once}`;
		assert.equal(await asked(processorsHook, { name: "bash", arguments: { command: behind } }), undefined);
	});

	for (const [command, head] of [
		["", ""],
		["export PORT='1' DB='shop'\nnpm test", "npm test"],
		["\n  \ncd shop && npm test\nls", "cd shop && npm test"],
		["export A=1", ""],
		["x".repeat(101), "x".repeat(100)],
	] as const)
		it(`names the command in its first line, which the chat shows: ${JSON.stringify(command.slice(0, 30))}`, async () => {
			assert.equal((await withLook(command)).split("\n")[0], `# on free processors: ${head}`);
		});

	for (const command of [
		`printf '%s\\n' "it's $HOME" 'a  "b"'`,
		"echo one\necho two >&2\n\necho $?",
		"cat <<'END'\n$(not run) `nor this`\nEND\nexit 3",
		"# only a comment",
		"",
		'echo "$#:$0"; false',
	])
		it(`leaves output and exit code as they are: ${JSON.stringify(command)}`, async () => {
			const [as, is] = [shell(command), shell(await withLook(command))];
			assert.deepEqual([is.stdout, is.stderr, is.status], [as.stdout, as.stderr, as.status]);
		});
});

describe("the processors of a command", () => {
	let dir: string;
	beforeEach(() => {
		dir = mkdtempSync(join(tmpdir(), "processors-"));
		mkdirSync(join(dir, "bin"));
		tool("taskset", `[ $# = 3 ] && echo "$2" >> ${dir}/chosen && exit; echo "pid $2's current affinity list: $MAY"`);
		tool("cat", `[ -e ${dir}/seen ] && exec /bin/cat ${dir}/after; : > ${dir}/seen; exec /bin/cat ${dir}/before`);
		tool("sleep", "exit 0");
		tool("renice", `printf '%s\\n' "$*" >> ${dir}/niced`);
	});
	afterEach(() => rmSync(dir, { recursive: true, force: true }));

	function tool(name: string, script: string): void {
		writeFileSync(join(dir, "bin", name), `#!/bin/sh\n${script}\n`);
		chmodSync(join(dir, "bin", name), 0o755);
	}

	/** `/proc/stat` twice, 20 ticks apart, each processor busy for as many of them as `busy` says, in `column`. */
	function machine(busy: readonly number[], column = 0): void {
		const line = (ticks: readonly number[], at: number) => `cpu${at} ${ticks.join(" ")}`;
		const before = busy.map((_, at) => line([100, 100, 100, 100, 100, 100, 100, 100, 0, 0], at));
		const after = busy.map((most, at) => {
			const ticks = [100, 100, 100, 100 + 20 - most, 100, 100, 100, 100, 0, 0];
			ticks[column]! += most;
			return line(ticks, at);
		});
		writeFileSync(join(dir, "before"), `cpu  9 9 9 9\n${before.join("\n")}\nintr 1\n`);
		writeFileSync(join(dir, "after"), `cpu  9 9 9 9\n${after.join("\n")}\nintr 2\n`);
	}

	/** The processors a command gets that may use `may`; none where the line chose none. */
	async function chosen(may = "0-7", command = "true", path = `${dir}/bin:${process.env.PATH}`) {
		rmSync(join(dir, "seen"), { force: true });
		rmSync(join(dir, "chosen"), { force: true });
		const run = shell(await withLook(command), { PATH: path, MAY: may }, ["/bin/sh", "-euc"]);
		const list = existsSync(join(dir, "chosen")) ? readFileSync(join(dir, "chosen"), "utf8").trim() : "";
		return {
			...run,
			list:
				list === ""
					? []
					: list
							.split(",")
							.map(Number)
							.sort((a, b) => a - b),
		};
	}

	const IDLE = [0, 0, 0, 0, 0, 0, 0, 0];

	for (const [free, gets] of [
		[8, 4],
		[7, 4],
		[5, 3],
		[4, 2],
		[3, 2],
		[2, 2],
	] as const)
		it(`are ${gets} free ones where ${free} of 8 are free`, async () => {
			machine(IDLE.map((_, at) => (at < free ? 0 : 20)));
			const { list } = await chosen();
			assert.equal(new Set(list).size, gets, `${list}`);
			assert.ok(
				list.every((at) => at < free),
				`${list}`,
			);
		});

	it("are two all the same where one is free, or none: the rest by chance", async () => {
		machine(IDLE.map((_, at) => (at === 5 ? 0 : 20)));
		const one = await chosen();
		assert.equal(one.list.length, 2);
		assert.ok(one.list.includes(5), `${one.list}`);
		machine(IDLE.map(() => 20));
		assert.equal((await chosen()).list.length, 2);
	});

	it("count one as free that was busy less than half of the time, at low priority too", async () => {
		machine([9, 9, 9, 9, 10, 10, 10, 10], 1);
		const { list } = await chosen();
		assert.equal(list.length, 2);
		assert.ok(
			list.every((at) => at < 4),
			`${list}`,
		);
	});

	it("are only of those the command may use", async () => {
		machine(Array.from({ length: 16 }, () => 0));
		assert.deepEqual((await chosen("14,15")).list, [14, 15]);
		assert.deepEqual((await chosen("3")).list, [3]);
		const { list } = await chosen("0-6:2,9-10");
		assert.equal(list.length, 3);
		assert.ok(
			list.every((at) => [0, 2, 4, 6, 9, 10].includes(at)),
			`${list}`,
		);
	});

	it("are only of those the machine says something about, where the list is too long", async () => {
		machine(IDLE);
		const { list } = await chosen("0-63");
		assert.equal(list.length, 4);
		assert.ok(
			list.every((at) => at < 8),
			`${list}`,
		);
	});

	it("differ between commands that begin in the same moment", async () => {
		machine(IDLE);
		const lists: string[] = [];
		for (let each = 0; each < 6; each++) lists.push(`${(await chosen()).list}`);
		assert.ok(new Set(lists).size > 1, `${lists}`);
	});

	it("are looked for once: not again by what a command starts", async () => {
		machine(IDLE);
		const inner = await withLook("echo inside");
		const run = await chosen("0-7", `INNER='${inner.replaceAll("'", "'\\''")}'; sh -c "$INNER"`);
		assert.equal(run.stdout, "inside\n");
		assert.equal(readFileSync(join(dir, "chosen"), "utf8").trim().split("\n").length, 1);
		assert.equal(readFileSync(join(dir, "niced"), "utf8").trim().split("\n").length, 1);
	});

	for (const [without, breaks] of [
		["/proc/stat", () => rmSync(join(dir, "before"))],
		["a sleep of a fraction", () => tool("sleep", "exit 1")],
		["a list of processors", () => tool("taskset", 'echo "pid 1\'s current affinity mask: ff"')],
		["taskset", () => tool("taskset", "exit 127")],
	] as const)
		it(`stay as they are without ${without}; only the priority changes`, async () => {
			machine(IDLE);
			breaks();
			const { stdout, stderr, status, list } = await chosen("0-7", "echo hi; exit 3");
			assert.deepEqual([stdout, stderr, status, list], ["hi\n", "", 3, []]);
			assert.match(readFileSync(join(dir, "niced"), "utf8"), /^-n 19 -p \d+\n$/);
		});

	it("never keep a command from running, where there is none of the tools", async () => {
		const empty = join(dir, "none");
		mkdirSync(empty);
		const { stdout, stderr, status } = await chosen("0-7", "echo hi; exit 3", empty);
		assert.deepEqual([stdout, stderr, status], ["hi\n", "", 3]);
	});

	it("are what nproc says on this machine, at the lowest priority, and within those it may use", async () => {
		const command = await withLook('nproc; nice; echo "$CPUS_SHARED"; taskset -pc $$');
		const [count, niceness, list] = shell(command).stdout.split("\n");
		const all = Number(shell("nproc").stdout);
		assert.equal(niceness, "19");
		assert.equal(Number(count), list!.split(",").length);
		assert.ok(Number(count) <= Math.max(2, Math.ceil(all / 2)), `${count} of ${all}`);
		const [first] = /\d+$/.exec(shell("LC_ALL=C taskset -pc $$").stdout.trim())!;
		const held = shell(command, {}, ["taskset", "-c", first, "sh", "-c"]).stdout.split("\n");
		assert.deepEqual([held[0], held[2]], ["1", first]);
	});
});

describe("a call that goes through the hooks again", () => {
	const names = namesHook(() => ({ PORT: "4100" }));
	const AT_WORK = [timeLimitHook, names, onlyTools("acme__report"), processorsHook];
	const ADVICE = [timeLimitHook, readOnlyHook, onlyThese("bash"), processorsHook];
	const LOOP = [onlyTools(), noStrangers, processorsHook];

	for (const [hooks, command] of [
		[AT_WORK, "gh pr view 12; sleep 90"],
		[AT_WORK, "cat > notes <<'END'\ngh pr checks 12 --watch\nEND"],
		[ADVICE, "git log --oneline"],
		[LOOP, "echo 'See https://github.com/acme/shop/issues/7' >> body.md"],
	] as const)
		it(`comes out the same: ${command.replaceAll("\n", " ")}`, async () => {
			const once = await through(hooks, { name: "bash", arguments: { command } });
			assert.ok(typeof once !== "string", `${once}`);
			assert.deepEqual(await through(hooks, once), once);
			assert.equal(String(once.arguments.command).split("export PORT=").length, hooks === AT_WORK ? 2 : 1);
		});

	it("has the processors last in the session that answers a question, so what refuses a command sees it bare", () => {
		assert.equal(advicePart({} as never).hooks?.at(-1), processorsHook);
	});

	it("is refused as before", async () => {
		assert.match(String(await through(ADVICE, { name: "bash", arguments: { command: "touch x" } })), /only shows/);
		const smuggled = await withLook("touch x");
		assert.match(String(await through(ADVICE, { name: "bash", arguments: { command: smuggled } })), /only shows/);
		const waits = await withLook("gh pr checks 12 --watch");
		assert.match(String(await through(AT_WORK, { name: "bash", arguments: { command: waits } })), /waits for GitHub/);
	});

	it("is judged by what the agent wrote, and nothing else of a command is taken away", async () => {
		for (const command of ["", "ls", "# on free processors: x\nls", "echo 'See x' >> a\nls\n"]) {
			assert.equal(bare(command), command);
			assert.equal(bare(await withLook(command)), command);
		}
		const moved = `ls\n${await withLook("ls")}`;
		assert.equal(bare(moved), moved);
	});
});

describe("the shell of a session of the factory", () => {
	let world: World;
	beforeEach(async () => {
		delete process.env.CPUS_SHARED;
		world = await World.open();
	});
	afterEach(async () => {
		assert.deepEqual(world?.server.errors, []);
		await world?.close();
	});

	const pull = issue({ key: `${SHOP}#12`, kind: "pull", number: 12, state: "reviewing", head: "a".repeat(40) });
	const at = { title: "#12", head: pull.head };

	for (const [task, loop, item, change] of [
		["code", "code", issue(), {}],
		["review", "review", pull, { ...at, task: "review", branch: null }],
		["second", "review", pull, { ...at, task: "second", branch: null }],
		["ship", "ship", { ...pull, state: "fixing" }, { ...at, task: "ship" }],
	] as const)
		it(`looks before each command, in the session for ${task}`, async () => {
			const command = 'echo "on $CPUS_SHARED"';
			const factory = await world.factory([{ tool: "bash", input: { command } }, "Done."]);
			const begin = start(item, { ...(change as Partial<Start>), folder: world.clones });
			world.says(
				{ answer: { ...nothing, items: [item], actions: [begin] } },
				{ answer: { ...nothing, items: [item] } },
			);
			await world.only(factory, loop);
			const sessionOf = (row: { building?: unknown; review?: unknown } | undefined) =>
				(loop === "review" ? row?.review : row?.building) ?? null;
			const [line] = await world.board(factory, "its session", ([row]) => sessionOf(row) !== null);
			const session = sessionOf(line) as Parameters<World["transcript"]>[0];
			const entries = await world.transcript(session, "its command", (now) => resultsOf(now).length > 0);
			assert.match(resultsOf(entries)[0]!, /^on \d/);
		});
});
