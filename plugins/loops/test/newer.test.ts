// A loop with an older ready-made text: what it takes by itself after an update, what it only offers, and what stays.
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { until } from "@earendil-works/pi-roam/v1";
import { within } from "@earendil-works/pi-roam/v1/testing";
import { newerOf } from "../newer.ts";
import { FORMER, TEMPLATES } from "../templates.generated.ts";
import { type At, handIn, World } from "./kit.ts";

const today = (name: string) => TEMPLATES[name]!.trim();
const was = (name: string, number: number) => FORMER[name]![number - 1]!.text.trim();
const count = (text: string) => text.split("\n\n").length;

/** `text` with each paragraph of `adds` before its paragraph `at`. */
function added(text: string, ...adds: readonly (readonly [at: number, paragraph: string])[]): string {
	const all = text.split("\n\n");
	for (const [at, paragraph] of adds.toReversed()) all.splice(at, 0, paragraph);
	return all.join("\n\n");
}

const OURS = "Write in French.";
const ALSO = "Look at `web/` only.";

/** Every text that was shipped before, and whether a person has to read today's before it is theirs. */
const OLDER = [
	["architecture-review", 1, false],
	["bug-hunt", 1, false],
	["tidy-issues", 1, true],
	["tidy-issues", 2, true],
	["tidy-issues", 3, false],
	["forgotten-branches", 1, false],
] as const;

const newer = (name: string, asks: boolean, text = today(name)) => (asks ? { text, says: "newerDoesMore" } : { text });

describe("a text that nobody changed", () => {
	it("becomes today's, but from before Tidy issues did more by itself it is only offered", () => {
		assert.deepEqual(
			Object.entries(FORMER).flatMap(([name, former]) => former.map((_, at) => `${name} ${at + 1}`)),
			OLDER.map(([name, number]) => `${name} ${number}`),
		);
		for (const [name, number, asks] of OLDER)
			assert.deepEqual(newerOf(was(name, number)), newer(name, asks), `${name} ${number}`);
	});

	it("keeps what a person added, one paragraph or two, where it stood and each once", () => {
		for (const [name, number, asks] of OLDER) {
			const old = was(name, number);
			// Behind as many paragraphs as before; what stood last stays last.
			const place = (at: number) => (at === count(old) ? count(today(name)) : at);
			for (let first = 0; first <= count(old); first++) {
				const one = added(today(name), [place(first), OURS]);
				assert.deepEqual(newerOf(added(old, [first, OURS])), newer(name, asks, one), `${name} ${number}`);
				for (let second = first; second <= count(old); second++) {
					const two = added(today(name), [place(first), OURS], [place(second), ALSO]);
					const mine = added(old, [first, OURS], [second, ALSO]);
					assert.deepEqual(newerOf(mine), newer(name, asks, two), `${name} ${number}: ${first}, ${second}`);
				}
			}
		}
	});

	it("has a paragraph added behind the first of Tidy issues still second, and all else is today's", () => {
		for (const number of [1, 2]) {
			const text = newerOf(added(was("tidy-issues", number), [1, OURS]))!.text.split("\n\n");
			assert.equal(text[1], OURS);
			assert.deepEqual(text.toSpliced(1, 1), today("tidy-issues").split("\n\n"));
		}
	});

	it("gets no second copy of what today's says already", () => {
		const issues = today("bug-hunt").split("\n\n")[2]!;
		assert.deepEqual(newerOf(`${was("bug-hunt", 1)}\n\n${issues}`), { text: today("bug-hunt") });
	});

	it("is known also with more than one empty line between its paragraphs", () => {
		const spaced = was("bug-hunt", 1).replaceAll("\n\n", "\n \n\n");
		assert.deepEqual(newerOf(spaced), { text: today("bug-hunt") });
	});

	it("has nothing newer when it is today's, also with more in it, or was never a ready-made one", () => {
		for (const name of Object.keys(TEMPLATES)) {
			assert.equal(newerOf(today(name)), undefined, name);
			assert.equal(newerOf(added(today(name), [1, OURS])), undefined, name);
		}
		for (const own of ["", "Compare the prices.", "# Bug hunt\n\nHunt the bugs of the shop."])
			assert.equal(newerOf(own), undefined, own);
	});
});

describe("a text that somebody changed", () => {
	const reworded = (text: string, from: string, to: string) => {
		assert.ok(text.includes(from), from);
		return text.replace(from, to);
	};
	const moved = (text: string) => {
		const [title, what, ...rest] = text.split("\n\n");
		return [what, title, ...rest].join("\n\n");
	};

	it("stays, and hears that there is a newer one", () => {
		const hunt = was("bug-hunt", 1);
		for (const [name, mine] of [
			["bug-hunt", reworded(hunt, "a person would", "a customer would")],
			["bug-hunt", added(reworded(hunt, "a person would", "a customer would"), [1, OURS])],
			["bug-hunt", hunt.split("\n\n").toSpliced(3, 1).join("\n\n")],
			["bug-hunt", moved(hunt)],
			["tidy-issues", reworded(was("tidy-issues", 3), "few and clear", "very few")],
		] as const)
			assert.deepEqual(newerOf(mine), { text: today(name), says: "newerStays" }, mine);
	});

	it("hears that the newer one does more by itself, where it does", () => {
		for (const number of [1, 2]) {
			const mine = reworded(was("tidy-issues", number), "propose how to have", "say how to have");
			assert.deepEqual(newerOf(mine), { text: today("tidy-issues"), says: "newerDoesMore" }, `${number}`);
		}
	});

	it("hears nothing where only the paragraph that is newer today was changed", () => {
		for (const mine of [
			reworded(was("bug-hunt", 1), "**Issues:** no.", "**Issues:** yes."),
			reworded(was("tidy-issues", 3), "that line on top", "that line first"),
			reworded(today("bug-hunt"), "a person would", "a customer would"),
		])
			assert.equal(newerOf(mine), undefined, mine);
	});
});

describe("after an update", () => {
	let world: World;
	beforeEach(async () => {
		world = await World.open();
	});
	afterEach(async () => {
		assert.deepEqual(world?.server.errors, []);
		await world?.close();
	});

	const loops = ({ list }: At) =>
		world.with(list, (held, ctx) => until(held.loops!, (all) => all.length === 4, within("the loops", ctx)));

	it("a loop whose text nobody changed has today's, and all else of it is as before", async () => {
		const at = await world.loop([handIn({ title: "T", text: "t" }), "Done."], {
			name: "Hunt",
			instruction: added(was("bug-hunt", 1), [1, OURS]),
			on: true,
		});
		await world.ran(at);
		for (const instruction of [
			was("tidy-issues", 1),
			was("forgotten-branches", 1).replace("14\ndays", "30\ndays"),
			"Read.",
		])
			await world.with(at.list, (held, ctx) =>
				held.addLoop!({ name: "Other", when: { kind: "every", minutes: 60 }, instruction }, ctx),
			);
		const before = await loops(at);
		const expected = added(today("bug-hunt"), [1, OURS]);
		for (const start of ["first", "second"]) {
			await world.restart();
			await world.seen(at, `today's text at the ${start} start`, ({ instruction }) => instruction === expected);
			assert.deepEqual(
				await loops(at),
				before.map((each) => (each.loop === at.loop ? { ...each, instruction: expected } : each)),
				start,
			);
		}
	});
});
