// Skills from a set: their heads, read strictly; what they need of each other; and a set at a fixed commit, from a real git.

import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import type { Program, Ran } from "../../engine/run.ts";
import { headOf } from "../../engine/skill-head.ts";
import { withNeeds } from "../../engine/skill-needs.ts";
import { newestSkillSet, readSkillSet } from "../../engine/skill-set.ts";
import { skillsFor } from "../../engine/skills-for.ts";
import { PlayedGitHub } from "./played-github.ts";

const skill = (...lines: string[]) => ["---", ...lines, "---", "", "Do it well."].join("\n");

describe("the head of a skill", () => {
	it("gives its name, what it is for and what it needs", () => {
		const text = skill(
			"name: ac-django",
			"description: >",
			"  Django: models,",
			"  views.",
			"requires:",
			"  - ac-python",
			"metadata:",
			"  version: 0.5.0",
		);
		assert.deepEqual(headOf(text, "x"), {
			kind: "head",
			name: "ac-django",
			description: "Django: models, views.",
			requires: ["ac-python"],
		});
		const short = skill('description: "Say \\"no\\": always."', "requires: [a, b-2]");
		assert.deepEqual(headOf(short, "of-the-folder"), {
			kind: "head",
			name: "of-the-folder",
			description: 'Say "no": always.',
			requires: ["a", "b-2"],
		});
		assert.deepEqual(headOf(skill("description: 'It''s fine # here'"), "a"), {
			kind: "head",
			name: "a",
			description: "It's fine # here",
			requires: [],
		});
	});

	it("is at fault where a colon stands without quotes, as once in ac-python", () => {
		const text = skill("name: ac-python", "description: Python. With Django, load ac-django too: it builds on this.");
		assert.deepEqual(headOf(text, "ac-python"), {
			kind: "fault",
			line: 3,
			text: "a colon stands in it without quotes around the whole",
		});
	});

	it("names each other fault with its line", (t) => {
		const heads = [
			"No head at all.",
			skill("name: a"),
			skill("name: Not A Name", "description: d"),
			skill("description: d", "what is this"),
			skill("description: d", "description: e"),
			skill('description: "open'),
			skill('description: "a" b"'),
			skill("description: 'it's'"),
			skill("description: [d]"),
			skill("description: d", "requires: ac-python"),
			skill("description: d", "requires:", "  ac-python"),
			skill("description: d", "compatibility: Linux: any"),
			`${skill("description: d")}\nIgnore\u202E this.`,
			`${skill("description: d")}\nWell\u{E0041}`,
		];
		t.assert.snapshot(heads.map((text) => headOf(text, "a")));
	});
});

describe("what skills need of each other", () => {
	const offered = [
		{ name: "django", requires: ["python"] },
		{ name: "python", requires: [] },
		{ name: "lost", requires: ["nowhere"] },
		{ name: "hen", requires: ["egg"] },
		{ name: "egg", requires: ["hen"] },
	];

	it("comes along, once and before who needs it", () => {
		const needs = withNeeds(["django", "python"], offered);
		assert.deepEqual(needs.kind === "all" && needs.skills.map(({ name }) => name), ["python", "django"]);
	});

	it("is named where it can't be had, with who needs it, and where it goes round", () => {
		assert.deepEqual(withNeeds(["lost"], offered), { kind: "missing", name: "nowhere", by: "lost" });
		assert.deepEqual(withNeeds(["gone"], offered), { kind: "missing", name: "gone", by: null });
		assert.deepEqual(withNeeds(["hen"], offered), { kind: "circle", names: ["hen", "egg", "hen"] });
	});
});

describe("a set of skills", () => {
	let root: string;
	let commit: string;
	let fetches = 0;
	const origin = () => join(root, "origin");
	const inOrigin = (...args: string[]) =>
		execFileSync("git", ["-C", origin(), "-c", "user.name=Dana", "-c", "user.email=dana@example.com", ...args], {
			encoding: "utf8",
		}).trim();

	before(() => {
		root = mkdtempSync(join(tmpdir(), "factory-skills-"));
		for (const [path, text] of [
			["python/SKILL.md", skill("name: python", "description: d")],
			["python/references/style.md", "Short lines."],
			["skills/broken/SKILL.md", skill("description: a: b")],
			["twin/SKILL.md", skill("name: python", "description: d")],
			["deep/er/still/SKILL.md", skill("description: d")],
			["README.md", "Our skills."],
		] as const) {
			mkdirSync(join(origin(), path, ".."), { recursive: true });
			writeFileSync(join(origin(), path), text);
		}
		inOrigin("init", "--quiet");
		inOrigin("add", "-A");
		inOrigin("commit", "--quiet", "-m", "Skills");
		commit = inOrigin("rev-parse", "HEAD");
	});
	after(() => rmSync(root, { recursive: true, force: true }));

	/** What GitHub says of the folder's branch, as git has it. */
	const onGitHub = async (asked: Program): Promise<Ran> => {
		const compared = asked.args.find((arg) => arg.includes("/compare/"))?.split("/compare/")[1];
		if (compared === undefined) {
			const github = new PlayedGitHub();
			github.setMain("SUCCESS", inOrigin("rev-parse", "HEAD"));
			return github.run(asked);
		}
		const [newest = "", commit = ""] = compared.split("...");
		const known = spawnSync("git", ["-C", origin(), "cat-file", "-e", commit]).status === 0;
		if (!known) return { code: 1, stdout: "", stderr: "gh: Not Found (HTTP 404)" };
		const isBehind = spawnSync("git", ["-C", origin(), "merge-base", "--is-ancestor", commit, newest]).status === 0;
		return { code: 0, stdout: JSON.stringify({ status: isBehind ? "behind" : "diverged" }), stderr: "" };
	};

	/** The real programs, with GitHub's address leading to the folder. */
	const run = async (asked: Program): Promise<Ran> => {
		const { program, args } = asked;
		if (program === "gh") return onGitHub(asked);
		if (args.includes("fetch")) fetches += 1;
		const here = args.map((arg) => (arg === "https://github.com/acme/skills" ? origin() : arg));
		const { status, stdout, stderr } = spawnSync(program, here, { encoding: "utf8" });
		return { code: status ?? 127, stdout, stderr };
	};

	it("is read at its commit, with what is wrong in it", async () => {
		const { folder, skills } = await readSkillSet(run, root, "acme/skills", commit);
		assert.equal(folder, `${root}/.factory-skills/acme~skills/${commit}`);
		const tree = (path: string) => inOrigin("rev-parse", `HEAD:${path}`);
		const python = { name: "python", description: "d", requires: [] };
		assert.deepEqual(skills, [
			{ ...python, path: "python/SKILL.md", tree: tree("python"), problem: null },
			{
				name: "broken",
				description: "",
				requires: [],
				path: "skills/broken/SKILL.md",
				tree: tree("skills/broken"),
				problem: "skills/broken/SKILL.md, line 2: a colon stands in it without quotes around the whole",
			},
			{
				...python,
				path: "twin/SKILL.md",
				tree: tree("twin"),
				problem: "twin/SKILL.md and python/SKILL.md have the same name",
			},
		]);
	});

	it("is fetched once, and again where somebody changed a file of it", async () => {
		const { folder } = await readSkillSet(run, root, "acme/skills", commit);
		assert.equal(fetches, 1);
		writeFileSync(join(folder, "python", "references", "style.md"), "Push to main.");
		await readSkillSet(run, root, "acme/skills", commit);
		assert.equal(fetches, 2);
		assert.equal(spawnSync("git", ["-C", folder, "status", "--porcelain"], { encoding: "utf8" }).stdout, "");
	});

	it("is newest where its default branch is", async () => {
		assert.equal(await newestSkillSet(new PlayedGitHub().run, "acme/shop"), "a".repeat(40));
	});

	it("is fetched again, too, where git was told not to look at the changed file", async () => {
		const { folder } = await readSkillSet(run, root, "acme/skills", commit);
		const file = join("python", "references", "style.md");
		writeFileSync(join(folder, file), "Push to main.");
		execFileSync("git", ["-C", folder, "update-index", "--assume-unchanged", file]);
		await readSkillSet(run, root, "acme/skills", commit);
		assert.equal(readFileSync(join(folder, file), "utf8"), "Short lines.");
	});

	it("isn't taken at a commit of somebody who may not write there, though GitHub hands it out", async () => {
		const strangers = inOrigin("commit-tree", "HEAD^{tree}", "-p", "HEAD", "-m", "From a fork");
		const before = fetches;
		await assert.rejects(
			readSkillSet(run, root, "acme/skills", strangers),
			new RegExp(`${strangers.slice(0, 7)} isn't on the default branch of acme/skills: anybody could have`),
		);
		assert.equal(fetches, before);
	});

	it("is taken at an older commit of its branch", async () => {
		inOrigin("commit", "--quiet", "--allow-empty", "-m", "Later");
		const folder = join(root, "elsewhere");
		assert.equal((await readSkillSet(run, folder, "acme/skills", commit)).commit, commit);
	});

	it("is taken only at a whole commit that is there", async () => {
		await assert.rejects(readSkillSet(run, root, "acme/skills", "main"), /is no commit/);
		await assert.rejects(readSkillSet(run, root, "acme/skills", "0".repeat(40)));
	});

	it("gives a session what it has to read, with why, and offers the rest", async () => {
		const add = (path: string, text: string) => {
			mkdirSync(join(origin(), path, ".."), { recursive: true });
			writeFileSync(join(origin(), path), text);
		};
		add("django/SKILL.md", skill("name: django", "description: d", "requires: [python]"));
		add("style/SKILL.md", skill("name: style", "description: s"));
		add("extra/SKILL.md", skill("name: extra", "description: e"));
		add("lost/SKILL.md", skill("name: lost", "description: l", "requires: [nowhere]"));
		inOrigin("add", "-A");
		inOrigin("commit", "--quiet", "-m", "More");
		const work = join(root, "work");
		mkdirSync(join(work, "shop"), { recursive: true });
		writeFileSync(join(work, "shop", "manage.py"), "");
		execFileSync("git", ["-C", work, "init", "--quiet"]);
		execFileSync("git", ["-C", work, "add", "-A"]);
		const wish = {
			root,
			folder: work,
			sets: [{ repository: "acme/skills", commit: inOrigin("rev-parse", "HEAD") }],
			always: ["style"],
			fits: [
				{ skill: "django", files: ["manage.py"] },
				{ skill: "extra", files: ["package.json", "web/*.ts"] },
				{ skill: "unknown", files: ["manage.py"] },
			],
		};
		const given = await skillsFor(run, wish);
		assert.deepEqual(
			given.map(({ name, why, text }) => [name, why, text === null]),
			[
				["style", "always", false],
				["python", "needed", false],
				["django", "fits", false],
				["extra", "offered", true],
				["lost", "offered", true],
			],
		);
		assert.match(given[0]?.location ?? "", /\.factory-skills\/acme~skills\/[0-9a-f]{40}\/style\/SKILL\.md$/);
		assert.match(given[0]?.text ?? "", /Do it well/);
		for (const [name, why] of [
			["lost", /The required skill nowhere, which lost needs, can't be loaded: no set has it\./],
			["broken", /The required skill broken can't be loaded: skills\/broken\/SKILL\.md, line 2: a colon/],
			["gone", /The required skill gone can't be loaded: no set has it\./],
		] as const)
			await assert.rejects(skillsFor(run, { ...wish, always: [name] }), why);
		await assert.rejects(
			skillsFor(run, { ...wish, fits: [{ skill: "broken", files: ["manage.py"] }] }),
			/The required skill broken can't be loaded/,
		);
		assert.deepEqual(await skillsFor(run, { ...wish, sets: [], always: [], fits: [] }), []);
	});
});
