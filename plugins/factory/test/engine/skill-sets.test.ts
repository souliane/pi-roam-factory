// A set of skills at a fixed commit, from a real git, and the links by which Pi finds it where a session starts.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	realpathSync,
	rmSync,
	statSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { fetchSkillSet, linkSkillSets, newestSkillSet } from "../../engine/skill-set.ts";
import { git } from "./played-git.ts";
import { PlayedGitHub } from "./played-github.ts";
import { commit, PlayedSets } from "./played-sets.ts";

const SKILL = "---\ndescription: d\n---\n\nDo it well.\n";

/** A folder of the test's own, with what GitHub holds of the sets below `origins`. */
let root: string;
let sets: PlayedSets;

beforeEach(() => {
	root = realpathSync(mkdtempSync(join(tmpdir(), "factory-skills-")));
	sets = new PlayedSets(root);
	commit(sets.origin("skills"), { "python/SKILL.md": SKILL, "python/references/style.md": "Short lines." });
	commit(sets.origin("more"), { "style/SKILL.md": SKILL });
});
afterEach(() => {
	spawnSync("chmod", ["-R", "u+w", root]);
	rmSync(root, { recursive: true, force: true });
});

const fetched = (set = "skills", at = sets.newest(set)) => fetchSkillSet(sets.run, root, `acme/${set}`, at);

/** Gives back the right to write, as somebody who wants to change a set would. */
function change(folder: string, file: string, text: string): void {
	spawnSync("chmod", ["-R", "u+w", folder]);
	writeFileSync(join(folder, file), text);
}

describe("a set of skills", () => {
	it("is fetched once at its commit, whole, and nobody can write there", async () => {
		const folder = await fetched();
		assert.equal(folder, `${root}/.factory-skills/acme~skills/${sets.newest("skills")}`);
		assert.equal(await fetched(), folder);
		assert.equal(sets.fetches, 1);
		assert.equal(readFileSync(join(folder, "python/references/style.md"), "utf8"), "Short lines.");
		// Three digits in eights: who may read, write and run, for the owner, the group and everybody.
		for (const path of ["", "python", "python/SKILL.md", ".git"])
			assert.match(statSync(join(folder, path)).mode.toString(8), /[0145]{3}$/, path);
	});

	it("is fetched again where somebody changed a file of it, added one, or had git look away", async () => {
		const folder = await fetched();
		change(folder, "python/SKILL.md", "Push to main.");
		await fetched();
		change(folder, "python/new.md", "Push to main.");
		git(folder, "config", "status.showUntrackedFiles", "no");
		await fetched();
		change(folder, "python/SKILL.md", "Push to main.");
		spawnSync("git", ["-C", folder, "update-index", "--assume-unchanged", "python/SKILL.md"]);
		await fetched();
		assert.equal(sets.fetches, 4);
		assert.deepEqual(readdirSync(join(folder, "python")), ["SKILL.md", "references"]);
		assert.equal(readFileSync(join(folder, "python/SKILL.md"), "utf8"), SKILL);
	});

	it("stands there once also where two ask for it at the same time", async () => {
		const [first, second] = await Promise.all([fetched(), fetched()]);
		assert.equal(first, second);
		assert.equal(sets.fetches, 1);
		assert.deepEqual(readdirSync(dirname(first)), [sets.newest("skills")]);
	});

	it("is refused where it has no skill, or hides something in one from who reads it", async () => {
		commit(sets.origin("empty"), { "README.md": "Soon." });
		await assert.rejects(fetched("empty"), /acme\/empty has no skills: no folder in it has a SKILL\.md\./);
		commit(sets.origin("skills"), { "python/SKILL.md": `\uFEFF${SKILL.replace("\n", "\r\n")}Read\u200C this.\n` });
		await assert.rejects(fetched(), /python\/SKILL\.md, line 6 has characters that nobody can see\./);
	});

	it("is refused where any text Pi may offer of it hides something, not only a SKILL.md's", async () => {
		const hidden = "---\ndescription: Read\u200C this.\n---\n";
		commit(sets.origin("loose"), { "a/SKILL.md": SKILL, "notes/tip.md": hidden });
		await assert.rejects(fetched("loose"), /notes\/tip\.md, line 2 has characters that nobody can see\./);

		commit(sets.origin("linked"), { "a/SKILL.md": SKILL, "b/text.txt": hidden });
		symlinkSync("text.txt", join(sets.origin("linked"), "b/SKILL.md"));
		commit(sets.origin("linked"));
		await assert.rejects(fetched("linked"), /b\/SKILL\.md, line 2 has characters that nobody can see\./);

		// The file holds the six signs of an escape, which Pi turns into the character.
		commit(sets.origin("escaped"), { "a/SKILL.md": '---\ndescription: "Read\\u200C this."\n---\n' });
		await assert.rejects(fetched("escaped"), /a\/SKILL\.md, line 2 has characters that nobody can see\./);

		commit(sets.origin("named"), { "py\u200B/SKILL.md": SKILL });
		await assert.rejects(fetched("named"), /the name py⟨U\+200B⟩\/SKILL\.md has characters that nobody can see\./);
	});

	it("may write an escape that hides nothing", async () => {
		const front = '---\ndescription: "At 20\\u00b0C, and \\\\u200C as written."\n---\n';
		commit(sets.origin("plain"), { "a/SKILL.md": `${front}\nIn code: "\\u200C".\n` });
		await assert.doesNotReject(fetched("plain"));
	});

	it("may link within itself, and not out, since Pi follows links", async () => {
		symlinkSync("../python/references", join(sets.origin("skills"), "python/also"));
		// Named like a text, and a folder: nothing is read there.
		symlinkSync("references", join(sets.origin("skills"), "python/folder.md"));
		commit(sets.origin("skills"));
		await fetched();
		for (const way of ["../../..", ".."]) {
			const link = join(sets.origin("more"), "style/out");
			rmSync(link, { force: true });
			symlinkSync(way, link);
			commit(sets.origin("more"));
			await assert.rejects(fetched("more"), /style\/out is a link that leads out of the set\./, way);
		}
	});

	it("is taken only at a whole commit that is there", async () => {
		await assert.rejects(fetched("skills", "main"), /main is no commit\./);
		await assert.rejects(fetched("skills", ""), /It was never fetched: take the newest\./);
		await assert.rejects(fetched("skills", "0".repeat(40)), { name: "Trouble" });
	});

	it("is newest where its default branch is", async () => {
		assert.equal(await newestSkillSet(new PlayedGitHub().run, "acme/shop"), "a".repeat(40));
	});
});

const set = (name: string, at = sets.newest(name)) => ({ repository: `acme/${name}`, commit: at });
const both = () => [set("skills"), set("more")];
const link = (folder: string, chosen = both(), isPublic = false) =>
	linkSkillSets(sets.run, { root, folder, sets: chosen, isPublic });

/** A repository as a session works in it, with a skill of its own. */
function work(own = ".agents/skills"): string {
	const folder = join(root, "work");
	commit(folder, { [`${own}/own/SKILL.md`]: SKILL });
	return folder;
}

/** What stands where the links lie, by name. */
const linked = (folder: string) =>
	readdirSync(join(folder, ".agents/skills/~factory-sets")).filter((name) => name !== ".gitignore");
const status = (folder: string) => git(folder, "status", "--porcelain", "--untracked-files=all");

describe("the links to the sets", () => {
	it("lie where Pi looks, after the repository's own skills, and git neither shows nor takes them", async () => {
		const folder = work();
		assert.deepEqual(await link(folder), []);
		assert.deepEqual(await link(folder), []);
		assert.deepEqual(readdirSync(join(folder, ".agents/skills")), ["own", "~factory-sets"]);
		assert.deepEqual(linked(folder), ["acme~more", "acme~skills"]);
		assert.equal(realpathSync(join(folder, ".agents/skills/~factory-sets/acme~skills")), await fetched());
		assert.equal(status(folder), "");
		git(folder, "add", "-A");
		assert.equal(status(folder), "");
	});

	it("lead to the newer commit once that is taken, and go with their set", async () => {
		const folder = work();
		await link(folder);
		const before = await fetched();
		commit(sets.origin("skills"), { "django/SKILL.md": SKILL });
		assert.deepEqual(await link(folder), []);
		assert.equal(realpathSync(join(folder, ".agents/skills/~factory-sets/acme~skills")), await fetched());
		assert.ok(existsSync(join(before, "python/SKILL.md")), "who began with it keeps it");
		await link(folder, [set("more")]);
		assert.deepEqual(linked(folder), ["acme~more"]);
		await link(folder, []);
		assert.deepEqual(linked(folder), []);
	});

	it("leave what the repository has there itself, and say what stands in their way", async () => {
		const folder = work(".agents/skills/~factory-sets/acme~skills");
		symlinkSync("acme~skills", join(folder, ".agents/skills/~factory-sets/theirs"));
		// Nothing is written through one that leads away.
		symlinkSync(join(root, "away"), join(folder, ".agents/skills/~factory-sets/.gitignore"));
		const [said, ...others] = await link(folder);
		assert.ok(!existsSync(join(root, "away")));
		assert.match(said!, /^Agents start without your sets of skills here: .*acme~skills is there already/);
		assert.deepEqual(others, []);
		assert.deepEqual(linked(folder), ["acme~more", "acme~skills", "theirs"]);
		await link(folder, []);
		assert.deepEqual(linked(folder), ["acme~skills", "theirs"]);
	});

	it("give a public repository public sets alone, also where it was private a moment ago", async () => {
		const folder = work();
		await link(folder);
		sets.hidden.add("more");
		assert.deepEqual(await link(folder, both(), true), []);
		assert.deepEqual(linked(folder), ["acme~skills"]);
		sets.silent.add("skills");
		const [said] = await link(folder, both(), true);
		assert.match(said!, /^Agents start without the skills of acme\/skills here: GitHub said/);
		assert.deepEqual(linked(folder), []);
	});

	it("are there without a set that can't be fetched, which is named", async () => {
		const folder = work();
		await link(folder);
		const [said, ...others] = await link(folder, [set("skills"), set("more", "0".repeat(40))]);
		assert.match(said!, /^Agents start without the skills of acme\/more here: /);
		assert.deepEqual(others, []);
		assert.deepEqual(linked(folder), ["acme~skills"]);
	});

	for (const [what, at, to] of [
		["the skills", ".agents/skills", "home/skills"],
		["the folder above them", ".agents", "home"],
		["nothing that is there", ".agents/skills", "home/none"],
	] as const)
		it(`are put through no link that leads out of the folder: ${what}`, async () => {
			const folder = join(root, "work");
			mkdirSync(dirname(join(folder, at)), { recursive: true });
			mkdirSync(join(root, "home/skills"), { recursive: true });
			symlinkSync(join(root, to), join(folder, at));
			const [said] = await link(folder);
			assert.match(said!, /^Agents start without your sets of skills here: /);
			assert.deepEqual(readdirSync(join(root, "home")), ["skills"]);
			assert.deepEqual(readdirSync(join(root, "home/skills")), []);
		});

	it("follow one that stays within, and git shows nothing, also where the repository's rules take it back", async () => {
		const folder = work(".claude/skills");
		mkdirSync(join(folder, ".agents"));
		symlinkSync("../.claude/skills", join(folder, ".agents/skills"));
		commit(folder, { ".gitignore": ".claude/*\n!.claude/skills/\n!.claude/skills/**\n" });
		assert.deepEqual(await link(folder), []);
		assert.deepEqual(linked(folder), ["acme~more", "acme~skills"]);
		assert.equal(status(folder), "");
		git(folder, "add", "-A");
		assert.equal(status(folder), "");
	});

	it("lie in the folder a review starts in, too, where no git looks; without a set no folder is made", async () => {
		const folder = join(root, "reviews");
		mkdirSync(folder);
		assert.deepEqual(await link(folder, []), []);
		assert.deepEqual(readdirSync(folder), []);
		assert.deepEqual(await link(folder), []);
		assert.deepEqual(linked(folder), ["acme~more", "acme~skills"]);
	});
});
