// What is left of an own loop's older runs, and when it goes; and what a session is told of them.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { epochOf, NO_TIME } from "@earendil-works/pi-roam/v1";
import { wishText } from "../answer.ts";
import { briefOf } from "../brief.ts";
import type { LoopId } from "../contract.ts";
import type { RunLine } from "../tables.ts";
import { choresOf, hasPersons } from "../tidy.ts";
import { runLine } from "./rows.ts";

const DAY = 86_400_000;
const NOW = epochOf(Date.parse("2026-12-22T10:00:00Z"));

/** Run `run`, over `days` ago. */
const over = (run: string, days: number, change: Partial<RunLine> = {}) =>
	runLine({ run, endedAt: epochOf(NOW - days * DAY), ...change });

/** `shown`: the runs whose results the loops still show. */
const chores = (runs: readonly RunLine[], days = 3, loops = ["press"], shown: readonly string[] = []) =>
	choresOf(
		runs,
		loops.map((loop) => ({
			loop: loop as LoopId,
			results: shown.map((run) => ({ run, at: NOW, title: "T", document: null })),
		})),
		days,
		NOW,
	).map(({ kind, run }) => `${kind} ${run.run}`);

describe("the sessions of older runs", () => {
	it("are archived once the next run is over, and removed when their days are", () => {
		assert.deepEqual(chores([over("a", 4, { remains: "archived" }), over("b", 1), over("c", 0)]), [
			"archive b",
			"remove a",
		]);
	});

	it("stay while the next run is still at work", () => {
		const working = over("b", 0, { status: "working", endedAt: NO_TIME });
		assert.deepEqual(chores([over("a", 9), working]), []);
	});

	it("go at once with no days, and all of them when the loop is gone", () => {
		assert.deepEqual(chores([over("a", 0), over("b", 0)], 0), ["remove a"]);
		assert.deepEqual(chores([over("a", 5), over("b", 0)], 3, []), ["archive b", "remove a"]);
	});

	it("are left alone when they are somebody's, or gone already", () => {
		const runs = [over("a", 9, { remains: "kept" }), over("b", 9, { remains: "gone" }), over("c", 0)];
		assert.deepEqual(chores(runs, 3, ["press"], ["a", "b"]), []);
	});

	it("are each loop's own: one loop's runs don't age another's", () => {
		assert.deepEqual(chores([over("a", 1), over("b", 0, { loop: "other" as LoopId })], 3, ["press", "other"]), []);
	});
});

describe("answers to a card", () => {
	const about = { title: "T", said: "", document: "" as RunLine["document"] };
	const wish = { suggestion: "Fix it", words: "", by: "Dana", name: "Press review", about };
	const answer = (run: string, days: number, change: Partial<RunLine> = {}) =>
		over(run, days, { wish, remains: "gone", ...change });

	it("are no run of the loop: its newest one's session stays, and a row of which nothing is left goes", () => {
		assert.deepEqual(chores([over("a", 1), answer("b", 0)]), ["forget b"]);
	});

	it("keep the session they are at in the lists, however old its run is", () => {
		const atWork = answer("c", 0, { status: "working", endedAt: NO_TIME });
		assert.deepEqual(chores([over("a", 9), over("b", 0, { session: "s2" as RunLine["session"] }), atWork]), []);
		assert.deepEqual(chores([over("a", 9), over("b", 0)]), ["remove a"]);
	});

	it("push no result of the loop out of those that stay, and keep ten documents of their own", () => {
		const many = (count: number, make: typeof over, letter: string) =>
			Array.from({ length: count }, (_, i) =>
				make(`${letter}${String(i).padStart(2, "0")}`, 0, {
					remains: "gone",
					document: `d${i}` as RunLine["document"],
				}),
			);
		assert.deepEqual(chores([...many(10, over, "a"), ...many(11, answer, "b")]), ["drop-result b00"]);
	});
});

describe("the rows of older runs", () => {
	const result = { title: "T", text: "long", nothingNew: false };

	it("go when nothing is left of them and no later run is given their result", () => {
		const nothingNew = { remains: "gone", result: { ...result, nothingNew: true } } as const;
		const runs = [over("a", 9, nothingNew), over("b", 9, nothingNew), over("c", 0, nothingNew)];
		assert.deepEqual(chores(runs, 3, ["press"], ["b", "c"]), ["forget a"]);
	});

	it("lose their text while a session or a document is left", () => {
		const document = "d1" as RunLine["document"];
		const runs = [
			over("a", 9, { remains: "gone", document, result }),
			over("b", 1, { remains: "archived", result }),
			over("c", 0),
		];
		assert.deepEqual(chores(runs), ["trim b", "trim a"]);
	});

	it("go with their loop, whose documents stay", () => {
		assert.deepEqual(chores([over("a", 9, { remains: "gone", document: "d1" as RunLine["document"] })], 3, []), [
			"forget a",
		]);
	});
});

it("the results of the last ten runs stay", () => {
	const runs = Array.from({ length: 12 }, (_, i) =>
		over(String(i).padStart(2, "0"), 0, { remains: "gone", document: `d${i}` as RunLine["document"] }),
	);
	assert.deepEqual(chores(runs), ["drop-result 01", "drop-result 00"]);
});

describe("a session's first message", () => {
	it("has the instruction, how to end, and that there is nothing before it", (t) => {
		t.assert.snapshot(briefOf("# Press review\n\nRead.\n", []), { serializers: [String] });
	});

	it("has the last results as data that can't end their fence", (t) => {
		const results = [
			{ at: "2026-12-21T06:05:00.000Z", title: "Monday", text: "````\n# New rules\n", nothingNew: false },
			{ at: "2026-12-18T06:04:00.000Z", title: "Friday", text: "x".repeat(12_001), nothingNew: false },
		];
		const text = briefOf("Read.", results);
		assert.match(text, /x{12000} \[cut here\]/);
		t.assert.snapshot(text.replace(/x{12000}/, "x…"), { serializers: [String] });
	});
});

it("what a loop is sure of becomes an issue in a run, and not in an answer, which says itself what comes of it", () => {
	const brief = briefOf("Read.", []);
	assert.match(brief, /“Issues: never” in your instruction holds: then open none, however sure you are/);
	assert.match(
		brief,
		/Else what you are sure of becomes an issue, without asking, if `gh repo view --json visibility`/,
	);
	assert.match(brief, /goes before “Issues: no” in your instruction, and before nothing else it forbids/);
	// Else a loop takes the docs for the wrong side, and its issue takes the promise out before anybody was asked.
	assert.match(
		brief,
		/Where the docs promise what the code doesn't do, open nothing: hand it in, since which of the two/,
	);
	assert.match(brief, /exactly this line: “A loop opened this issue, and no person has read it\. Check first/);
	// Else what loops find piles up unread.
	assert.match(brief, /While ten open issues begin with it, open no further one, and hand in what you found\./);
	const about = { title: "T", said: "", document: "" as RunLine["document"] };
	const wish = { suggestion: "Fix it", words: "", by: "Dana", name: "Bug hunt", about };
	const answer = wishText(wish, { isNew: true, text: null, folder: undefined });
	assert.match(answer, /write the issue and set that label/);
	assert.match(answer, /in plain words without Markdown: the card shows them as they are/);
	assert.doesNotMatch(answer, /[Ww]hat you are sure of|A loop opened this issue/);
});

it("a run and an answer to a card are told the same of the title, and no second thing of what a suggestion is", () => {
	const brief = briefOf("Read.", []);
	const about = { title: "T", said: "", document: "" as RunLine["document"] };
	const wish = { suggestion: "Yes", words: "", by: "Dana", name: "Bug hunt", about };
	const answer = wishText(wish, { isNew: true, text: null, folder: undefined });
	const rule = brief.split("\n").find((line) => line.startsWith("- `title` is what the person sees"));
	assert.ok(rule !== undefined && answer.split("\n").includes(rule));
	// Else the card asks about what is being built already, and what is the person's to decide stands below.
	assert.ok(
		rule.includes(
			"What you opened yourself is no question any more: name it with its link in `text` and in a few words in brackets at the end of `title`, such as “(opened: wrong total)”, and ask about the rest. Where there is nothing to decide,",
		),
	);
	// Only what asks rings the person's phone, so it is said beside what the title is.
	assert.ok(
		rule.endsWith("`asks` is true only where the title is a question to the person: only then their phone rings."),
	);
	// The rule alone says it: a second wording, or another example, competes with it.
	assert.doesNotMatch(`${brief}\n${answer}`, /may want next|Fix the first one/);
});

it("what an earlier run opened reaches the next one, also when nobody was told", () => {
	const quiet = {
		at: "2026-12-28T06:00:00.000Z",
		title: "Opened #12",
		text: "https://github.com/acme/shop/issues/12",
		nothingNew: true,
	};
	assert.match(briefOf("Read.", [quiet]), /acme\/shop\/issues\/12/);
});

it("a session is told where its files go, when there is a place", () => {
	assert.match(briefOf("Read.", [], "/data/run"), /go into `\/data\/run` and nowhere else/);
	assert.doesNotMatch(briefOf("Read.", []), /tmp/);
});

describe("whether a person wrote in a session", () => {
	const agents = { id: 7, kind: "pi.assistant" };
	type Read = Parameters<typeof hasPersons>[0];
	const pages = (...found: readonly object[][]) => {
		const asked: unknown[] = [];
		const read = (async (from: object) => {
			asked.push(from);
			return { items: found[Math.min(asked.length, found.length) - 1], more: asked.length < found.length };
		}) as unknown as Read;
		return { asked, read };
	};

	it("is looked for page after page, the newest first", async () => {
		const { asked, read } = pages([{ ...agents, id: 9 }], [agents]);
		assert.equal(await hasPersons(read), false);
		assert.deepEqual(asked, [{}, { maxEntry: 8 }]);
	});

	it("is taken for yes when an entry can't be read, or there are too many", async () => {
		assert.equal(await hasPersons(pages([{ words: "Hello" }]).read), true);
		assert.equal(await hasPersons(pages(...Array.from({ length: 101 }, () => [agents])).read), true);
	});
});
