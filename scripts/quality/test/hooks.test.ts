// git's hooks in a clone of their own: a bad commit, a bad message and a red main are refused, and a clone without them
// says so. What they start is played here; the real checks have their own tests.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const home = realpathSync(mkdtempSync(join(tmpdir(), "factory-hooks-")));
const clone = join(home, "clone");
const cache = process.env.XDG_CACHE_HOME;
process.env.XDG_CACHE_HOME = join(home, "cache");
const { faultsIn, GATE_FILES, hookFault, hooks, hooksFolder, install, installAt, isMerged, VERSION } = await import(
	"../hooks.ts"
);
if (cache === undefined) delete process.env.XDG_CACHE_HOME;
else process.env.XDG_CACHE_HOME = cache;

/** Refuses each kind of hook that `refuse` names, and says how it was called. */
const PLAYED = `#!/bin/sh
echo "prek $2 $5" >&2
[ "$2" != "--hook-type=$(cat "${home}/refuse")" ]
`;

function git(...args: readonly string[]) {
	const who = ["-c", "user.name=a", "-c", "user.email=a@b"];
	const { status, stdout, stderr } = spawnSync("git", [...who, ...args], { cwd: clone, encoding: "utf8" });
	return { isDone: status === 0, said: `${stdout}${stderr}`.trim() };
}

const refuse = (what: string) => writeFileSync(join(home, "refuse"), what);
const commit = (message = "fix: a") => git("commit", "--allow-empty", "-m", message);

before(async () => {
	mkdirSync(join(clone, "node_modules/.bin"), { recursive: true });
	git("init", "--quiet", "--initial-branch=work");
	writeFileSync(join(clone, ".pre-commit-config.yaml"), "repos: []\n");
	writeFileSync(join(clone, "node_modules/.bin/prek"), PLAYED);
	chmodSync(join(clone, "node_modules/.bin/prek"), 0o755);
	refuse("nothing");
	await install(join(clone, ".git/hooks"));
	// The gate itself, played: it refuses when it is asked at all.
	writeFileSync(
		join(home, "cache/factory-gate/gate/gate.ts"),
		'console.error("gate:", process.argv[2], process.argv[3]);\nprocess.exit(1);\n',
	);
});
after(() => rmSync(home, { recursive: true, force: true }));

describe("the hooks of a clone", () => {
	it("let a good commit through, once both have looked", () => {
		const { isDone, said } = commit();
		assert.ok(isDone, said);
		assert.match(said, /--hook-type=pre-commit[\s\S]*--hook-type=commit-msg/);
	});

	it("refuse a commit the checks don't like, and a message", () => {
		for (const what of ["pre-commit", "commit-msg"]) {
			refuse(what);
			assert.equal(commit().isDone, false, what);
		}
		refuse("nothing");
	});

	it("refuse where the packages aren't there, and say what to do", () => {
		const away = join(clone, "node_modules/.bin/prek");
		chmodSync(away, 0o644);
		const { isDone, said } = commit();
		chmodSync(away, 0o755);
		assert.equal(isDone, false);
		assert.match(said, /npm ci --ignore-scripts first/);
	});

	it("refuse where somebody took the checks' own settings away, but not in a history without any", () => {
		assert.ok(git("add", ".pre-commit-config.yaml").isDone && commit("build: checks").isDone);
		rmSync(join(clone, ".pre-commit-config.yaml"));
		const { isDone, said } = commit();
		assert.equal(isDone, false);
		assert.match(said, /is gone here, and with it every check/);
		assert.ok(
			git("checkout", "--quiet", "--orphan", "another").isDone && git("rm", "-r", "--quiet", "--cached", ".").isDone,
		);
		assert.ok(commit("fix: elsewhere").isDone);
		assert.ok(git("checkout", "--quiet", "--force", "work").isDone);
	});

	it("look at a merge as at any other commit", () => {
		assert.ok(git("checkout", "--quiet", "-b", "side", "HEAD~1").isDone && commit("fix: beside").isDone);
		refuse("pre-commit");
		const refused = git("merge", "--no-ff", "-m", "chore: together", "work");
		refuse("nothing");
		assert.equal(refused.isDone, false);
		git("merge", "--abort");
		assert.ok(git("merge", "--no-ff", "-m", "chore: together", "work").isDone);
		assert.ok(git("checkout", "--quiet", "work").isDone);
	});

	it("ask the gate when main moves here, and neither for a branch nor for what GitHub has", () => {
		assert.ok(git("branch", "other").isDone);
		const { isDone, said } = git("branch", "main");
		assert.equal(isDone, false);
		assert.match(said, /gate: moves main/);
		assert.ok(git("update-ref", "refs/remotes/origin/main", "HEAD").isDone);
		assert.ok(git("branch", "main").isDone);
	});

	it("refuse to push a workflow nobody has read, in whichever commit it stands, and nothing else", () => {
		const there = join(home, "github.git");
		const push = (branch: string) => git("push", "--quiet", "there", `HEAD:refs/heads/${branch}`);
		const change = (file: string, message: string) => {
			mkdirSync(join(clone, file, ".."), { recursive: true });
			writeFileSync(join(clone, file), `${message}\n`);
			assert.ok(git("add", "--all", "--", file).isDone && commit(message).isDone, message);
		};
		assert.ok(git("init", "--quiet", "--bare", there).isDone && git("remote", "add", "there", there).isDone);
		assert.ok(git("checkout", "--quiet", "-b", "flows").isDone);
		assert.ok(push("base").isDone);
		change("a.txt", "fix: a");
		assert.ok(push("plain").isDone);

		change(".GitHub/workflows/x.yml", "ci: x");
		change("b.txt", "fix: b");
		const { isDone, said } = push("flows");
		assert.equal(isDone, false);
		assert.match(said, /refused: it changes \.GitHub\/workflows\/x\.yml and a maintainer reads that first/);
		assert.ok(git("push", "--quiet", "there", "HEAD:refs/backup/flows").isDone, "a copy is no branch");
		assert.ok(git("rm", "--quiet", ".GitHub/workflows/x.yml").isDone && commit("ci: without x").isDone);
		assert.equal(push("flows").isDone, false, "a later commit takes it out, and it would be there all the same");
		assert.ok(git("update-ref", "refs/remotes/elsewhere/flows", "HEAD").isDone);
		assert.equal(push("flows").isDone, false, "another remote has it, and that says nothing about this one");

		process.env.WORKFLOWS_READ = "yes";
		const read = push("flows");
		delete process.env.WORKFLOWS_READ;
		assert.ok(read.isDone, read.said);
		change("c.txt", "fix: c");
		assert.ok(push("flows").isDone, "what is on GitHub already is no news");
		assert.ok(git("push", "--quiet", "there", ":refs/heads/flows").isDone);
		assert.ok(git("checkout", "--quiet", "work").isDone);
	});

	it("aren't written over somebody else's", async () => {
		const others = join(home, "others");
		mkdirSync(others);
		writeFileSync(join(others, "pre-commit"), "#!/bin/sh\nexit 0\n");
		await assert.rejects(install(others), /There is another hook already/);
	});

	it("are missed one by one, also when one can't be run", () => {
		assert.deepEqual(faultsIn(join(clone, ".git/hooks")), []);
		chmodSync(join(clone, ".git/hooks/commit-msg"), 0o644);
		assert.deepEqual(faultsIn(join(clone, ".git/hooks")), [
			"git has no hook commit-msg here, or an old one: npm run hooks:install",
		]);
		chmodSync(join(clone, ".git/hooks/commit-msg"), 0o755);
		assert.equal(faultsIn(home).length, 5);
	});

	it("count for nothing where the clone looks for them elsewhere, which is told", () => {
		assert.ok(git("config", "core.hooksPath", "/nowhere").isDone);
		assert.match(
			faultsIn(join(clone, ".git/hooks"))[0] ?? "",
			/looks for hooks in \/nowhere here: git config --local/,
		);
		assert.ok(git("config", "--unset", "core.hooksPath").isDone);
	});

	it("come for everybody only from what is merged", () => {
		const files = ["hooks.ts", ...GATE_FILES].map((file) => join(clone, "scripts/quality", file));
		mkdirSync(join(clone, "scripts/quality"), { recursive: true });
		assert.equal(isMerged(clone), false);
		for (const file of files) writeFileSync(file, "1");
		assert.ok(git("add", "scripts").isDone && commit("build: hooks").isDone);
		assert.ok(git("update-ref", "refs/remotes/origin/main", "HEAD").isDone);
		assert.ok(git("symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main").isDone);
		assert.equal(isMerged(clone), true);
		for (const file of files) {
			writeFileSync(file, "2");
			assert.equal(isMerged(clone), false, file);
			writeFileSync(file, "1");
		}
	});

	it("are left as they are by a session's setup, unless they are missing and merged", async () => {
		const own = join(clone, ".git/hooks");
		assert.match(await installAt(own, true, clone), /already\.$/);
		rmSync(join(own, "pre-commit"));
		writeFileSync(join(clone, "scripts/quality/hooks.ts"), "a branch's own");
		assert.match(await installAt(own, true, clone), /^The hooks change on this branch/);
		assert.equal(faultsIn(own).length, 1);
		writeFileSync(join(clone, "scripts/quality/hooks.ts"), "1");
		assert.match(await installAt(own, true, clone), /^The hooks stand in /);
		assert.deepEqual(faultsIn(own), []);
		await assert.rejects(installAt(null, false), /no git here/);
	});

	it("are found for the clone alone, and not where there is no git", () => {
		assert.equal(hooksFolder(join(clone, "/")), join(clone, ".git/hooks"));
		assert.equal(hooksFolder(join(clone, "node_modules/")), null);
		assert.equal(hooksFolder(join(home, "/")), null);
	});
});

it("a hook that is missing, old or somebody else's is told", () => {
	const [mine] = hooks("/node");
	assert.ok(mine);
	assert.equal(hookFault("pre-commit", mine.text), null);
	for (const text of [null, "#!/bin/sh\n", mine.text.replace(/version \d+/, "version 0")])
		assert.match(
			hookFault("pre-commit", text) ?? "",
			/no hook pre-commit here, or an old one: npm run hooks:install/,
		);
});

it("where nobody commits, as on GitHub's machine, none is missed", () => {
	const program = fileURLToPath(new URL("../hooks.ts", import.meta.url));
	const env = { ...process.env, CI: "true" };
	const { status, stderr } = spawnSync("node", [program], { encoding: "utf8", env });
	assert.deepEqual([status, stderr], [0, "Found 0 errors.\n"]);
});

it("a change of the hooks or of the gate raises their version, or no clone would ever get it", () => {
	const gate = GATE_FILES.map((file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8"));
	const texts = [...hooks("/node").map(({ text }) => text.replaceAll(home, "")), ...gate];
	const sum = createHash("sha256").update(texts.join("\n")).digest("hex").slice(0, 12);
	assert.deepEqual([VERSION, sum], [4, "b702a096820a"], "raise VERSION in hooks.ts, and write both here");
});
