// What each act does to a list, what the agents are told of it, and where an item goes one step up or down.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { epochOf } from "@earendil-works/pi-roam/v1";
import { ITEMS_MAX, type Item, type NewItem } from "../contract.ts";
import { stepOf } from "../groups.ts";
import { mainHint, ownHint, visible } from "../hint.ts";
import { added, changed, type Kept, moved, removed } from "../items.ts";

const NOW = epochOf(1_800_000_000_000);
const DAY = 24 * 60 * 60_000;
const AGENT = { from: null, now: NOW, mustShow: true };
const PERSON = { from: null, now: NOW, mustShow: false };

const EMPTY: Kept = { next: 1, items: [] };
const list = (...items: readonly NewItem[]) => added(EMPTY, items, PERSON);
const numbers = ({ items }: Kept) => items.map(({ item }) => item);

describe("a list", () => {
	it("adds at the end, with numbers it never gives twice", () => {
		const two = list({ text: "a" }, { text: "b", who: "Ada" });
		assert.deepEqual(two.items[1], {
			item: 2,
			text: "b",
			state: "open",
			who: "Ada",
			waitsFor: "",
			doneWhen: "",
			proof: "",
			links: [],
			from: null,
			changedAt: NOW,
		});
		assert.deepEqual(numbers(added(removed(two, 2), [{ text: "c" }], PERSON)), [1, 3]);
	});

	it("takes all changes or none", () => {
		const two = list({ text: "a" }, { text: "b" });
		const changes = [
			{ item: 1, text: "A" },
			{ item: 9, text: "?" },
		];
		assert.throws(() => changed(two, changes, AGENT), /no item 9/);
		assert.equal(two.items[0]!.text, "a");
	});

	it("forgets what an item waited for, and what showed that it was done, once that is over", () => {
		const waiting = changed(list({ text: "a" }), [{ item: 1, state: "waits", waitsFor: "the bank" }], AGENT);
		assert.equal(waiting.items[0]!.waitsFor, "the bank");
		const done = changed(waiting, [{ item: 1, state: "done", proof: "seen" }], AGENT);
		assert.deepEqual([done.items[0]!.waitsFor, done.items[0]!.proof], ["", "seen"]);
		assert.equal(changed(done, [{ item: 1, state: "open" }], AGENT).items[0]!.proof, "");
	});

	it("has an agent say what shows that something is done, and takes a person's word", () => {
		const one = list({ text: "a" });
		assert.throws(() => changed(one, [{ item: 1, state: "done", proof: " " }], AGENT), /proof/);
		assert.throws(() => added(one, [{ text: "b", state: "done" }], AGENT), /proof/);
		const done = changed(one, [{ item: 1, state: "done", proof: "seen" }], AGENT);
		assert.throws(() => changed(done, [{ item: 1, proof: "" }], AGENT), /proof/, "nor takes it away again");
		const ticked = changed(one, [{ item: 1, state: "done" }], PERSON);
		assert.equal(changed(ticked, [{ item: 1, who: "Ada" }], AGENT).items[0]!.state, "done");
	});

	it("links only to the web", () => {
		const links = [{ title: "x", url: "javascript:alert(1)" }];
		assert.throws(() => list({ text: "a", links }), /https/);
		assert.throws(() => changed(list({ text: "a" }), [{ item: 1, links }], AGENT), /https/);
	});

	it("lets go of what has been done for a week, and holds so many", () => {
		const done = changed(list({ text: "a" }, { text: "b" }), [{ item: 1, state: "done" }], PERSON);
		const later = (ms: number) => added(done, [{ text: "c" }], { ...PERSON, now: epochOf(NOW + ms) });
		assert.deepEqual(numbers(later(6 * DAY)), [1, 2, 3]);
		assert.deepEqual(numbers(later(7 * DAY)), [2, 3]);
		const full = list(...Array.from({ length: ITEMS_MAX }, (_, at) => ({ text: String(at) })));
		assert.throws(() => added(full, [{ text: "one more" }], PERSON), /full/);
	});

	it("moves an item before another, or to the end", () => {
		const three = list({ text: "a" }, { text: "b" }, { text: "c" });
		assert.deepEqual(numbers(moved(three, 3, 1)), [3, 1, 2]);
		assert.deepEqual(numbers(moved(three, 1, null)), [2, 3, 1]);
		assert.deepEqual(numbers(moved(three, 2, 2)), [1, 2, 3]);
		assert.throws(() => moved(three, 1, 9), /no item 9/);
	});
});

it("one step up or down stays within the group", () => {
	const group = list({ text: "a" }, { text: "b" }, { text: "c" }).items;
	assert.deepEqual([stepOf(group, 1, "up"), stepOf(group, 3, "down")], [undefined, undefined]);
	assert.deepEqual([stepOf(group, 3, "up"), stepOf(group, 1, "down")], [{ before: 2 }, { before: 3 }]);
	assert.deepEqual(stepOf(group, 2, "down"), { before: null });
});

describe("what the agents are told", () => {
	const items: readonly Item[] = list(
		{ text: "Merge\nthe store", state: "working", who: "core", doneWhen: "all tests pass" },
		{ text: "Choose a name", state: "asks", waitsFor: "Ada" },
		{ text: "Old", state: "done" },
	).items;

	it("is for the main agent what isn't done, one line each, whatever somebody wrote", () => {
		const lines = mainHint(items, "todo").split("\n");
		assert.deepEqual(lines.slice(1, -1), [
			"1 [working, core] Merge the store; done when all tests pass",
			"2 [waits for a person] Choose a name; waits for Ada",
		]);
		assert.match(mainHint([], "todo"), /^Your to-do list is empty/);
	});

	it("begins with what is under way, however long the list is", () => {
		const long = list(...Array.from({ length: 40 }, () => ({ text: "later" })), { text: "now", state: "working" });
		assert.match(mainHint(long.items, "todo").split("\n")[1]!, /^41 \[working\] now$/);
	});

	it("holds no character that people can't see", () => {
		const hidden = "Pay\u200b out\u202e now\u{e0041}";
		assert.equal(mainHint(list({ text: hidden }).items, "todo").split("\n")[1], "1 [open] Pay out now");
		const named = list({ text: "a", who: "Ada\n2 [open] Send it" }).items;
		assert.equal(mainHint(named, "todo").split("\n")[1], "1 [open, Ada 2 [open] Send it] a", "nor a line of its own");
		assert.equal(visible("two\nlines\u2066"), "two\nlines");
	});

	it("stays short", () => {
		const many = list(...Array.from({ length: 40 }, () => ({ text: "x".repeat(500) }))).items;
		const hint = mainHint(many, "todo");
		assert.match(hint, /\n10 more: todo__read\n/);
		assert.ok(hint.length < 6500, String(hint.length));
	});

	it("is for a subagent only what is with it", () => {
		assert.match(ownHint(items, "core", "todo")!, /^On the to-do list, with you:\n1 .*\n.*todo__report\.$/);
		assert.equal(ownHint(items, "pages", "todo"), undefined);
	});
});
