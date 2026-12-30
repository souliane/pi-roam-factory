// A factory as code: compared with what is shipped, written as files, read again, and what files would change. Pure
// functions over an invented factory.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isDeepStrictEqual } from "node:util";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import type { Loop as OwnLoop } from "../../loops/contract.ts";
import { loop as ownLoop } from "../../loops/test/sample.ts";
import { type Code, codeOf, FactoryFile, type Now, shippedText } from "../code.ts";
import { actsFor, asShipped, fileChanges, type Place, takeable, withFiles } from "../code-apply.ts";
import { type CodeFile, filesOf, withoutNames, wordsInside } from "../code-files.ts";
import { type Read, readCode } from "../code-read.ts";
import type { Settings } from "../contract.ts";
import { messages } from "../messages.ts";
import { SHIPPED } from "../shipped.ts";
import { stepsOf } from "../step-members.ts";
import type { StepSettings } from "../steps.ts";
import { textDifference, withNames } from "../text-difference.ts";
import { repository, SETTINGS } from "./sample.ts";

const MODEL = { provider: "p1", model: "clever-1", thinking: "high" } as unknown as ModelChoice;

/** A factory as shipped, with a place and a repository. */
function factory(over: Partial<Now> = {}, settings: Partial<Settings> = {}): Now {
	const all = { ...SETTINGS, ...SHIPPED, ...settings };
	return {
		settings: all,
		steps: stepsOf([], all),
		loops: ["code", "review", "ship"].map((loop) => ({
			loop,
			on: false,
			instruction: shippedText(loop),
			shipped: true,
		})),
		ownLoops: [],
		repositories: [repository("acme/shop")],
		...over,
	};
}

/** One whose every part differs from `factory()`. */
function changed(own: Partial<OwnLoop> = {}): Now {
	const [code, review, ship] = factory().loops;
	const when: OwnLoop["when"] = { kind: "days", days: ["mon", "fri"], at: "07:00", zone: "Europe/Vienna" };
	const settings: Partial<Settings> = {
		model: MODEL,
		tries: 3,
		merge: "by-itself",
		label: "robot",
		keepDays: 0,
		privateWords: ["Initech"],
		chatsHandOver: false,
	};
	const reviewing: StepSettings = {
		step: "review",
		model: { provider: MODEL.provider, model: "careful-2" as ModelChoice["model"] },
		thinking: "max",
		minutes: 60,
	};
	return factory(
		{
			steps: stepsOf([reviewing], { ...SETTINGS, ...settings }),
			loops: [
				{ ...code!, on: true },
				{ ...review!, on: true },
				{ ...ship!, instruction: "Bring it to the merge.\nBe quick.", shipped: false },
			],
			ownLoops: [ownLoop({ model: MODEL, when, ...own })],
			repositories: [repository("acme/shop"), repository("acme/search")],
		},
		settings,
	);
}

/** Its files with everything a person may add, or with nothing of it. */
const everything = (now: Now) => filesOf(codeOf(now));
const sparing = (now: Now) => filesOf(withoutNames(codeOf(now)));

function read(files: readonly CodeFile[]): Read {
	const said = readCode(files);
	assert.ok(said.kind === "read", `refused: ${JSON.stringify(said)}`);
	return said;
}

const T = { t: messages.in(undefined) };
/** What is done for `now` to be `to`: each call, on the factory or on its own loops. */
async function callsFor(from: Code, to: Code): Promise<readonly unknown[]> {
	const calls: unknown[] = [];
	const heard = (names: readonly string[]) =>
		Object.fromEntries(
			names.map((name) => [name, async (...args: unknown[]) => calls.push([name, ...args.slice(0, -1)])]),
		);
	const may = heard(["changeSettings", "changeStep", "switchLoop", "changeLoop", "addRepository"]);
	const own = { loops: [ownLoop()], hands: heard(["add", "switch", "change"]) };
	for (const { make } of actsFor(from, to, T)) await make({ may, own } as unknown as Place, context);
	return calls;
}
const whats = (from: Code, to: Code) => actsFor(from, to, T).map(({ what }) => what);

/** `factory.json` with `parts`, written as a person would. */
const factoryFile = (parts: object): CodeFile => ({
	path: "factory.json",
	text: JSON.stringify({ format: "souliane.factory", version: 1, ...parts }, null, 2),
});

describe("compared with what is shipped", () => {
	const back = (now: Now) => whats(codeOf(now), asShipped(codeOf(now)));

	it("a factory as shipped doesn't differ, whatever runs and whatever only a person knows", () => {
		const [code, ...others] = factory().loops;
		const known = { privateWords: ["Initech"], model: MODEL };
		assert.deepEqual(back(factory({ loops: [{ ...code!, on: true }, ...others] }, known)), []);
	});

	it("what differs goes back by one call for each thing, and shows by the lines of its files", async (t) => {
		const from = codeOf(changed());
		t.assert.snapshot(await callsFor(from, asShipped(from)));
		t.assert.snapshot(fileChanges(from, asShipped(from)).map(({ path }) => path));
	});

	it("a text of one's own that says the same doesn't differ", () => {
		const { loops } = factory();
		const same = loops.map((loop) => ({ ...loop, instruction: loop.instruction.trimEnd(), shipped: false }));
		assert.deepEqual(back(factory({ loops: same })), []);
	});
});

describe("the files", () => {
	it("are factory.json and one for each text that isn't shipped", (t) => {
		for (const { path, text } of everything(changed())) t.assert.snapshot(`${path}\n${text}`);
	});

	it("say nothing of a place or of private words, and of repositories only when asked for", () => {
		const all = everything(changed())
			.map(({ text }) => text)
			.join();
		for (const kept of ["/home/ada", '"location"', '"machine"', "Initech", '"privateWords"'])
			assert.ok(!all.includes(kept), `${kept} is in it`);
		const less = sparing(changed())
			.map(({ text }) => text)
			.join();
		assert.ok(all.includes("acme/shop") && !less.includes("acme/shop"));
	});

	it("have names of their own, whatever the loops are called", () => {
		const names = ["Coding", "Übersicht: täglich", "Übersicht  täglich", "新闻"];
		const ownLoops = names.map((name) => ownLoop({ name }));
		assert.deepEqual(
			filesOf(codeOf(factory({ ownLoops }))).map(({ path }) => path),
			[
				"factory.json",
				"loops/coding-2.md",
				"loops/ubersicht-taglich.md",
				"loops/ubersicht-taglich-2.md",
				"loops/loop.md",
			],
		);
	});

	it("read in again change nothing there, and make another factory the same", () => {
		const files = everything(changed());
		assert.deepEqual(read(files).problems, []);
		const [there, other] = [codeOf(changed()), codeOf(factory())];
		assert.deepEqual(whats(there, withFiles(there, read(files).code)), []);
		const made = withFiles(other, read(files).code);
		assert.deepEqual(whats(other, made), [
			"Settings",
			"Reviewing",
			"Coding",
			"Reviewing",
			"Shipping",
			"Press review",
			"acme/search",
		]);
		assert.deepEqual(filesOf(made), files);
	});

	it("tell which private words stand in them", () => {
		const files = sparing(changed({ instruction: "Read what the papers say about INITECH." }));
		assert.deepEqual(wordsInside(files, ["Initech", "Globex"]), ["Initech"]);
	});
});

describe("reading files", () => {
	it("refuses what is no factory, and one from a newer version", () => {
		const refused = (text: string) => readCode([{ path: "factory.json", text }]);
		assert.deepEqual(readCode([{ path: "loops/coding.md", text: "Build." }]), {
			kind: "refused",
			refused: "no-factory-file",
		});
		const broken = refused('{\n\t"a": 1,\n\tb\n}');
		assert.ok(broken.kind === "refused" && broken.refused === "no-json");
		assert.match(broken.why ?? "", /line 3/);
		for (const text of ["[]", "null", "{}", '{"format":"souliane.factory"}'])
			assert.deepEqual(refused(text), { kind: "refused", refused: "other-file" });
		assert.deepEqual(refused('{"format":"souliane.factory","version":2}'), { kind: "refused", refused: "newer" });
	});

	it("names what it doesn't know or can't take, and takes the rest", (t) => {
		const every = { kind: "every", minutes: 60 };
		const files = [
			factoryFile({
				colour: "red",
				settings: { agents: 50, tries: 4, agnets: 3, label: "", location: { machine: "m", folder: "/x" } },
				loops: { code: { everyMinutes: "often", on: true, text: "loops/gone.md" }, deploy: { on: true } },
				ownLoops: [
					{ name: "No time", text: "loops/a.md" },
					{
						name: "Wrong time",
						text: "loops/a.md",
						when: { kind: "days", days: ["mon", "funday"], at: "7:00", zone: "Europe/Vienna" },
					},
					{
						name: "On the moon",
						text: "loops/a.md",
						when: { kind: "days", days: ["mon"], at: "07:00", zone: "Moon/Sea" },
					},
					{ name: "Never", text: "loops/a.md", when: { kind: "never" } },
					{ name: "Good", text: "loops/a.md", when: every, on: "yes" },
					{ name: "Empty", text: "loops/empty.md", when: every },
					{ name: "Twice", text: "loops/a.md", when: every },
					{ name: "Twice", text: "loops/a.md", when: every },
				],
				repositories: ["acme/shop", "no repository", "acme/emails"],
				// What 0.0.2 wrote; the skill says it itself now.
				skillFits: [{ skill: "style", files: ["*.css"] }],
			}),
			{ path: "loops/a.md", text: "Read.\r\nTell.\r\n" },
			{ path: "loops/empty.md", text: "\n" },
			{ path: "loops/nobody.md", text: "Read." },
			{ path: "README.md", text: "Our factory." },
		];
		const { code, problems } = read(files);
		t.assert.snapshot(code);
		t.assert.snapshot(problems.map((problem) => JSON.stringify(problem)));
	});

	it("reads a file that says how often a loop looks, and says of that alone that it isn't taken", () => {
		const { code, problems } = read([factoryFile({ loops: { review: { on: true, everyMinutes: 60 } } })]);
		assert.deepEqual(code.loops, { review: { on: true } });
		assert.deepEqual(
			problems.map(({ where, what }) => [where, what]),
			[["loops.review.everyMinutes", { kind: "said", said: "unknown field" }]],
		);
	});

	it("names a field nobody knows, whatever it is called, and takes the rest", () => {
		const when = { kind: "every", minutes: 60 };
		for (const name of ["a b", "a/b", "a~b", "a~1b", "a\nb", "a: b", "a: missing", ""]) {
			const { code, problems } = read([
				factoryFile({
					[name]: 1,
					settings: { tries: 4, [name]: 1 },
					loops: { code: { on: true, [name]: 1 } },
					ownLoops: [{ name: "News", text: "loops/a.md", when, [name]: 1 }],
				}),
				{ path: "loops/a.md", text: "Read." },
			]);
			assert.deepEqual(
				new Set(problems.map(({ where }) => where)),
				new Set([name, `loops.code.${name}`, `ownLoops.“News”.${name}`, `settings.${name}`]),
			);
			assert.deepEqual(
				[code.settings, code.loops, code.ownLoops?.length],
				[{ tries: 4 }, { code: { on: true } }, 1],
			);
		}
	});

	it("names each faulty entry of a list, by its name or its place in the file", () => {
		const good = { text: "loops/a.md", when: { kind: "every", minutes: 60 } };
		const { code, problems } = read([
			factoryFile({
				ownLoops: [
					{ name: "One", ...good, on: "yes" },
					5,
					{ name: "Two", ...good, on: "no" },
					good,
					{ name: "Good", ...good },
				],
				repositories: ["no name", "acme/shop", 7, "nor this"],
			}),
			{ path: "loops/a.md", text: "Read." },
		]);
		assert.deepEqual(
			problems.map(({ where }) => where),
			[
				"ownLoops.“One”.on",
				"ownLoops.2",
				"ownLoops.“Two”.on",
				"ownLoops.4.name",
				"repositories.“no name”",
				"repositories.3",
				"repositories.“nor this”",
			],
		);
		assert.deepEqual(
			code.ownLoops?.map(({ name }) => name),
			["One", "Two", "Good"],
		);
		assert.deepEqual(code.repositories, ["acme/shop"]);
	});

	it("leaves out a list that is too long, whole", () => {
		const repositories = Array.from({ length: 1001 }, (_, index) =>
			index === 1000 ? "no name" : `acme/shop-${index}`,
		);
		const { code, problems } = read([factoryFile({ repositories })]);
		assert.equal(code.repositories, undefined);
		assert.deepEqual(
			problems.map(({ where }) => where),
			["repositories"],
		);
	});

	it("tells a wrong day once, as one that can't stand there, and takes the loop with it out", () => {
		const when = { kind: "days", days: ["mon", "funday"], at: "07:00", zone: "Europe/Vienna" };
		const { code, problems } = read([
			factoryFile({ ownLoops: [{ name: "News", text: "loops/a.md", when }] }),
			{ path: "loops/a.md", text: "Read." },
		]);
		assert.deepEqual(code.ownLoops, []);
		assert.deepEqual(
			problems.filter(({ what }) => what.kind !== "unused").map(({ where, what }) => [where, what]),
			[["ownLoops.“News”.when.days.2", { kind: "form" }]],
		);
	});

	it("names parts that aren't what they should be", (t) => {
		const { code, problems } = read([
			factoryFile({ settings: [], loops: 3, ownLoops: {}, repositories: "acme/shop" }),
		]);
		assert.deepEqual(code, { settings: {}, loops: {} });
		t.assert.snapshot(problems.map((problem) => JSON.stringify(problem)));
	});

	it("finds the files below a folder, and those picked one by one, without their folders", () => {
		const files = everything(changed());
		const below = files.map(({ path, text }) => ({ path: `my-factory/${path}`, text }));
		const picked = files.map(({ path, text }) => ({ path: path.replace("loops/", ""), text }));
		for (const same of [below, picked]) assert.deepEqual(read(same), read(files));
	});
});

describe("files read in", () => {
	const said = (now: Now) => read(sparing(now)).code;

	it("change in a loop of one's own only what differs, and nothing by the order days are written in", async () => {
		const now = codeOf(changed());
		const other = said(changed({ on: false, when: { kind: "every", minutes: 90 }, instruction: "Read less." }));
		assert.deepEqual(await callsFor(now, withFiles(now, other)), [
			["switch", "l1", false],
			["change", "l1", { when: { kind: "every", minutes: 90 }, instruction: "Read less." }],
		]);
		const at = (days: ("mon" | "fri")[]) =>
			codeOf(changed({ when: { kind: "days", days, at: "07:00", zone: "Europe/Vienna" } }));
		assert.deepEqual(whats(at(["fri", "mon"]), withFiles(at(["fri", "mon"]), at(["mon", "fri"]))), []);
	});

	it("bring a changed text back to the shipped one", async () => {
		const now = codeOf(changed());
		const calls = await callsFor(now, withFiles(now, said(factory())));
		assert.ok(calls.some((call) => isDeepStrictEqual(call, ["changeLoop", { loop: "ship", instruction: null }])));
	});

	it("may hold one value alone, such as how long a step may take: the rest stays", async () => {
		const now = codeOf(factory());
		const file = `{ "format": "souliane.factory", "version": 1, "steps": { "code": { "minutes": 30 } } }`;
		const { code } = read([{ path: "factory.json", text: file }]);
		assert.deepEqual(await callsFor(now, withFiles(now, code)), [["changeStep", { step: "code", minutes: 30 }]]);
	});

	it("leave out a loop whose name two have here", () => {
		const now = factory({ ownLoops: [ownLoop(), ownLoop({ loop: "own2" as OwnLoop["loop"], on: false })] });
		const { code, twice } = takeable(said(changed()), codeOf(now), () => true);
		assert.deepEqual([code.ownLoops, twice], [[], ["Press review"]]);
	});

	it("leave out a model this Pi doesn't offer; a new loop comes without it", () => {
		const { code, models } = takeable(said(changed()), codeOf(factory()), () => false);
		assert.deepEqual(models, ["clever-1", "careful-2"]);
		assert.ok(!("model" in code.settings) && !("model" in code.steps!.review!) && !("model" in code.ownLoops![0]!));
	});
});

describe("a file from before Pi carried the skills", () => {
	const steps = { default: { skills: null }, code: { minutes: 30, skills: null }, review: { skills: [] } };

	it("is read without a word where nobody had any", () => {
		const { code, problems } = read([factoryFile({ steps, skillSets: [] })]);
		assert.deepEqual(problems, []);
		assert.deepEqual(code, { settings: {}, loops: {}, steps: { default: {}, code: { minutes: 30 }, review: {} } });
	});

	it("names what had something in it as left out, and takes the rest", () => {
		const skillSets = [{ repository: "acme/skills", commit: "a".repeat(40) }];
		const review = { minutes: 60, skills: ["style"] };
		const { code, problems } = read([factoryFile({ steps: { ...steps, review }, skillSets })]);
		assert.deepEqual(problems.map(({ where, what }) => [where, what]).sort(), [
			["skillSets", { kind: "said", said: "unknown field" }],
			["steps.review.skills", { kind: "said", said: "unknown field" }],
		]);
		assert.deepEqual(code.steps?.review, { minutes: 60 });
		assert.ok(!("skillSets" in code));
	});
});

it("a new shape of the code comes with a new number", (t) => {
	// Changed? Then raise `VERSION` in `code.ts`, where an older file can't be read.
	t.assert.snapshot(JSON.stringify(FactoryFile));
});

describe("two texts", () => {
	const told = (from: string, to: string) =>
		textDifference(from, to).map(({ kind, text }) => `${{ same: " ", gone: "-", new: "+" }[kind]}${text}`);

	it("differ by lines, in their order", () => {
		assert.deepEqual(told("a\nb\nc\nd", "a\nc\nx\nd"), [" a", "-b", " c", "+x", " d"]);
		assert.deepEqual(told("a\nb", "a\nb"), [" a", " b"]);
		assert.deepEqual(told("a\na", "a"), [" a", "-a"]);
		assert.deepEqual(told("a", "b"), ["-a", "+b"]);
		assert.deepEqual(told("", "a\n\nb"), ["+a", "+", "+b"]);
	});

	it("in a JSON text name what they stand below", () => {
		const text = (minutes: number) =>
			JSON.stringify({ steps: { code: { minutes: 5 }, ship: { minutes } } }, null, "\t");
		const lines = withNames(textDifference(text(60), text(30))).filter(({ kind }) => kind !== "same");
		assert.deepEqual(
			lines.map((line) => line.text),
			['steps › ship › "minutes": 60', 'steps › ship › "minutes": 30'],
		);
	});

	it("so long that comparing takes too long are told as replaced", () => {
		const long = (mark: string) => Array.from({ length: 1100 }, (_, line) => `${mark}${line}`).join("\n");
		const lines = told(`same\n${long("a")}`, `same\n${long("b")}`);
		assert.equal(lines.length, 2201);
		assert.deepEqual([lines[0], lines[1], lines.at(-1)], [" same", "-a0", "+b1099"]);
	});
});
