// A factory as code: compared with what is shipped, written as files, read again, and what files would change. Pure
// functions over an invented factory.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { codeOf, type Now, shippedText } from "../code.ts";
import { type Change, keyOf } from "../code-change.ts";
import { backToShipped, difference } from "../code-difference.ts";
import { type CodeFile, filesOf, shared, wordsInside } from "../code-files.ts";
import { type Plan, planOf } from "../code-plan.ts";
import { type Read, readCode } from "../code-read.ts";
import type { Settings } from "../contract.ts";
import type { OwnLoop } from "../own-loops.ts";
import { SHIPPED, SHIPPED_MINUTES } from "../shipped.ts";
import { textDifference } from "../text-difference.ts";
import { ownLoop, repository, SETTINGS } from "./sample.ts";

const MODEL = { provider: "p1", model: "clever-1", thinking: "high" } as unknown as ModelChoice;

/** A factory as shipped, with a place and a repository. */
function factory(over: Partial<Now> = {}, settings: Partial<Settings> = {}): Now {
	return {
		settings: { ...SETTINGS, ...SHIPPED, ...settings },
		loops: ["code", "review", "ship"].map((loop) => ({
			loop,
			on: false,
			everyMinutes: SHIPPED_MINUTES,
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
	return factory(
		{
			loops: [
				{ ...code!, on: true },
				{ ...review!, everyMinutes: 60 },
				{ ...ship!, instruction: "Bring it to the merge.\nBe quick.", shipped: false },
			],
			ownLoops: [ownLoop({ model: MODEL, when, ...own })],
			repositories: [repository("acme/shop"), repository("acme/search")],
		},
		{ model: MODEL, agents: 4, tries: 3, merge: "by-itself", label: "robot", keepDays: 0, privateWords: ["Initech"] },
	);
}

/** Its files with everything a person may add, or with nothing of it. */
const everything = (now: Now) => filesOf(codeOf(now));
const sparing = (now: Now) => filesOf(shared(codeOf(now), { repositories: false, privateWords: false }));

function read(files: readonly CodeFile[]): Read {
	const said = readCode(files);
	assert.ok(!("refused" in said), `refused: ${JSON.stringify(said)}`);
	return said;
}

const plan = (files: readonly CodeFile[], now: Now, offered = true): Plan =>
	planOf(codeOf(now), read(files).code, () => offered);
const keys = (changes: readonly Change[]) => changes.map(keyOf);

/** `factory.json` with `parts`, written as a person would. */
const factoryFile = (parts: object): CodeFile => ({
	path: "factory.json",
	text: JSON.stringify({ format: "souliane.factory", version: 1, ...parts }, null, 2),
});

describe("compared with what is shipped", () => {
	it("a factory as shipped doesn't differ, whatever runs and whatever only a person knows", () => {
		const [code, ...others] = factory().loops;
		const now = factory({ loops: [{ ...code!, on: true }, ...others] }, { privateWords: ["Initech"] });
		assert.deepEqual(backToShipped(codeOf(now)), []);
	});

	it("each thing that differs is one way back", (t) => {
		t.assert.snapshot(backToShipped(codeOf(changed())));
	});

	it("a text of one's own that says the same doesn't differ", () => {
		const { loops } = factory();
		const same = loops.map((loop) => ({ ...loop, instruction: loop.instruction.trimEnd(), shipped: false }));
		assert.deepEqual(backToShipped(codeOf(factory({ loops: same }))), []);
	});
});

describe("the files", () => {
	it("are factory.json and one for each text that isn't shipped", (t) => {
		for (const { path, text } of everything(changed())) t.assert.snapshot(`${path}\n${text}`);
	});

	it("say nothing of a place; of repositories and private words only when asked for", () => {
		const all = everything(changed())
			.map(({ text }) => text)
			.join();
		for (const place of ["/home/ada", '"location"', '"machine"'])
			assert.ok(!all.includes(place), `${place} is in it`);
		const less = sparing(changed())
			.map(({ text }) => text)
			.join();
		for (const extra of ["acme/shop", "Initech"]) assert.ok(all.includes(extra) && !less.includes(extra), extra);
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
		assert.deepEqual(plan(files, changed()).changes, []);
		assert.deepEqual(keys(plan(files, factory()).changes), [
			"settings.model",
			"settings.agents",
			"settings.tries",
			"settings.label",
			"settings.keepDays",
			"settings.privateWords",
			"settings.merge",
			"loops.code.on",
			"loops.review.everyMinutes",
			"loops.ship.text",
			"repositories.acme/search",
		]);
	});

	it("tell which private words stand in them", () => {
		const files = sparing(changed({ instruction: "Read what the papers say about INITECH." }));
		assert.deepEqual(wordsInside(files, ["Initech", "Globex"]), ["Initech"]);
	});
});

describe("reading files", () => {
	it("refuses what is no factory, and one from a newer version", () => {
		const refused = (text: string) => readCode([{ path: "factory.json", text }]);
		assert.deepEqual(readCode([{ path: "loops/coding.md", text: "Build." }]), { refused: "no-factory-file" });
		assert.deepEqual(refused('{\n\t"a": 1,\n\tb\n}'), { refused: "no-json", line: 3 });
		assert.deepEqual(refused('{\n\t"a": 1'), { refused: "no-json", line: 2 });
		for (const text of ["[]", "null", "{}", '{"format":"souliane.factory"}'])
			assert.deepEqual(refused(text), { refused: "other-file" });
		assert.deepEqual(refused('{"format":"souliane.factory","version":2}'), { refused: "newer" });
	});

	it("names what it doesn't know or can't take, with its line, and takes the rest", (t) => {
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

describe("what files would change", () => {
	it("in a loop of one's own only what differs", () => {
		const files = sparing(changed({ on: false, when: { kind: "every", minutes: 90 }, instruction: "Read less." }));
		assert.deepEqual(keys(plan(files, changed()).changes), [
			"ownLoops.Press review.on",
			"ownLoops.Press review.when",
			"ownLoops.Press review.text",
		]);
	});

	it("not the order days are written in", () => {
		const at = (days: ("mon" | "fri")[]) =>
			codeOf(changed({ when: { kind: "days", days, at: "07:00", zone: "Europe/Vienna" } }));
		assert.deepEqual(difference(at(["fri", "mon"]), at(["mon", "fri"])), []);
	});

	it("a changed text back to the shipped one", () => {
		const change = plan(sparing(factory()), changed()).changes.find((each) => keyOf(each) === "loops.ship.text");
		assert.deepEqual(change, {
			kind: "loop",
			loop: "ship",
			field: "text",
			from: "Bring it to the merge.\nBe quick.",
			to: null,
		});
	});

	it("no loop whose name two have here", () => {
		const now = factory({ ownLoops: [ownLoop(), ownLoop({ loop: "own2" as OwnLoop["loop"], on: false })] });
		const { changes, twice } = plan(sparing(changed()), now);
		assert.deepEqual(
			keys(changes).filter((key) => key.startsWith("ownLoops")),
			[],
		);
		assert.deepEqual(twice, ["Press review"]);
	});

	it("no new loop of one's own, and says which: this version makes none", () => {
		const { changes, noNew } = plan(everything(changed()), factory());
		assert.ok(!keys(changes).some((key) => key.startsWith("ownLoops")));
		assert.deepEqual(noNew, ["Press review"]);
		assert.deepEqual(plan(everything(factory()), factory()).noNew, []);
	});

	it("no model this Pi doesn't offer", () => {
		const { changes, noModel } = plan(sparing(changed()), factory(), false);
		assert.ok(!keys(changes).includes("settings.model"));
		assert.deepEqual(
			noModel.map(({ change, model }) => [keyOf(change), model.model]),
			[["settings.model", "clever-1"]],
		);
	});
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

	it("so long that comparing takes too long are told as replaced", () => {
		const long = (mark: string) => Array.from({ length: 1100 }, (_, line) => `${mark}${line}`).join("\n");
		const lines = told(`same\n${long("a")}`, `same\n${long("b")}`);
		assert.equal(lines.length, 2201);
		assert.deepEqual([lines[0], lines[1], lines.at(-1)], [" same", "-a0", "+b1099"]);
	});
});
