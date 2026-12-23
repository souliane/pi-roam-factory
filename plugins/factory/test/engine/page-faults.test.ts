// What counts as a new fault of a page, and what is said of it.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type FoundFault, faultInWords, MOST_FAULTS, newFaults, type Step } from "../../engine/page-faults.ts";

const PAGE = { page: "/basket", width: 390 };
const step = (element: string, id = "", ...classes: string[]): Step => ({ element, id, classes });
const pale = (...steps: Step[]): FoundFault => ({ rule: "color-contrast", steps });
const SUM = pale(step("main"), step("p", "", "sum"));
const NOTE = pale(step("main"), step("small"));

/** A page as the script saw it, twice the same unless `later` says otherwise. */
const looked = (faults: readonly FoundFault[], later = faults) => ({ width: 390, rounds: [faults, later] });
const newIn = (before: readonly FoundFault[], after: readonly FoundFault[]) =>
	newFaults(PAGE, looked(before), looked(after));

describe("a fault of a page", () => {
	it("is new when there are more of its kind than before, and says where", () => {
		assert.deepEqual(newIn([SUM], [SUM, NOTE, NOTE]), [
			{ ...PAGE, rule: "color-contrast", count: 2, at: ["main > small"] },
		]);
	});

	it("is not new when it only moved, or was there in one of two looks alone", () => {
		assert.deepEqual(newIn([SUM], [NOTE]), []);
		assert.deepEqual(newFaults(PAGE, looked([]), looked([SUM], [])), []);
		assert.deepEqual(newFaults(PAGE, looked([SUM], []), looked([SUM])), []);
	});

	it("is not new where the same place had it before, such as a list with more rows", () => {
		assert.deepEqual(newIn([SUM], [SUM, SUM, SUM]), []);
		assert.deepEqual(newIn([SUM], [SUM, SUM, SUM, NOTE])[0]?.count, 1);
	});

	it("is not new where the page had more of them before than the script tells of", () => {
		const many = Array.from({ length: MOST_FAULTS }, () => SUM);
		assert.deepEqual(newIn(many, [...many, { rule: "label", steps: [] }]), []);
	});

	it("counts for nothing when the script never tells of its kind", () => {
		assert.deepEqual(newIn([], [{ rule: "obey-me", steps: [] }]), []);
	});

	it("keeps of a stranger's names only what holds no sentence, link or mark", () => {
		const hostile = [
			step("div", "x`y", "Fixes#5", "ok"),
			step("p`@ada", "", "a"),
			step("b", "a b", "i".repeat(32), "\u202Ex"),
		];
		assert.deepEqual(newIn([], [pale(...hostile)])[0]?.at, ["div.ok > b"]);
	});

	it("is told in the factory's own words, its places apart from them", () => {
		const [fault] = newIn([], [SUM]);
		assert.equal(
			faultInWords({ ...fault!, page: "/basket`<b>" }),
			"Text stands out too little from what is behind it: 1 more than before on `/basket b`, 390 wide. " +
				"The factory's own check of the page found it. Elements: `main > p.sum`.",
		);
	});
});
