// A repair's report is taken once each comment its agent was given has its answer. Until then the tool says what lacks.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { JsonObject } from "@earendil-works/pi-roam/v1";
import { issue, SHOP, start, type World, worldForEach } from "./kit.ts";

let world: World;
worldForEach((opened) => {
	world = opened;
});

const HEAD = "0a1b2c3d";
const pull = issue({ key: `${SHOP}#12`, kind: "pull", number: 12, state: "fixing", head: HEAD });

const comment = (text: string) => ({ author: "dana", text });
const finding = (thread: string, text: string) => ({ thread, path: "basket.py", line: 12, comments: [comment(text)] });
const HIDDEN = "\n\n<!-- factory:finding begun=2026-07-01T10:00:00Z -->";
const PRIVATE = "src/cart.py:12: The form takes any price from the browser.";

const answer = (thread: string | null, text = "Fixed in 1f2e3d4c.") => ({ thread, text });
const report = (...answers: ReturnType<typeof answer>[]) => ({ answers, description: null });

/** What the engine hears of a repair that was given `facts` and handed in each of `reports`, and what each call answered. */
async function repaired(facts: JsonObject, reports: readonly JsonObject[]) {
	const tool = "souliane__factory__ship__answers";
	const factory = await world.factory([...reports.map((input) => ({ tool, input })), "Done."]);
	const given = { number: 12, title: "Add gift cards", outsider: false, ...facts };
	const begin = start(pull, { task: "ship", title: "Repair #12", head: HEAD, folder: world.clones, facts: given });
	return world.handedIn(factory, pull, begin, reports.length);
}

describe("a repair's report", () => {
	// Four calls and an answer each: a busy machine needs longer than other tests get.
	it("is refused until each finding and the remarks have an answer", { timeout: 300_000 }, async () => {
		const long = "The name of this function says much too little about what it does to the basket of a buyer.";
		const facts = {
			findings: [finding("T1", "An empty basket crashes."), finding("here-1", `${long}${HIDDEN}`)],
			remarks: [comment(`Say in the README what a gift card is.${HIDDEN}`), comment("And add\na test.")],
			private_findings: PRIVATE,
		};
		const taken = report(
			answer("T1"),
			answer("T1", "A test holds it now."),
			answer("here-1", "Not changed: only the other pull request can make this green."),
			answer(null),
		);
		const { report: heard, said } = await repaired(facts, [
			report(answer("T1"), answer(null)),
			report(answer("T1"), answer("here-1")),
			report(answer("T1"), answer("here-1"), answer(null), answer("T9")),
			taken,
		]);
		assert.deepEqual(heard, taken);
		assert.ok(
			said[0]!.includes(`No answer for \`thread\` "here-1": “${long.slice(0, 80)}”`),
			"its first 80 characters",
		);
		assert.doesNotMatch(said[0]!, /"T1"|factory:finding|remarks/);
		assert.match(said[0]!, /If you changed nothing for one, answer that, too: “Not changed: ” and why\./);
		assert.match(said[1]!, /`thread` null, one for all of the `remarks`: “Say in the README what a gift card is\.”/);
		assert.match(said[1]!, /gift card is\.”, “And add a test\.”/);
		assert.match(said[2]!, /`thread` "T9" isn't one of the facts' `findings`: leave that answer out\./);
		assert.doesNotMatch(said[2]!, /No answer/);
		for (const each of said) assert.doesNotMatch(each, /any price/);
	});

	it("needs one answer for a remark, also where no finding is open", async () => {
		const facts = { findings: [], remarks: [comment("Add a test.")] };
		const taken = report(answer(null));
		const { report: heard, said } = await repaired(facts, [report(), taken]);
		assert.deepEqual(heard, taken);
		assert.match(said[0]!, /No answer with `thread` null.*“Add a test\.”/);
	});

	it("may be empty where there is nothing to answer, but answers no thread that isn't there", async () => {
		const facts = { problems: ["This check fails: test"], findings: [], remarks: [], private_findings: PRIVATE };
		const { report: heard, said } = await repaired(facts, [report(answer("T1")), report()]);
		assert.deepEqual(heard, report());
		assert.match(said[0]!, /`thread` "T1" isn't one of the facts' `findings`/);
		assert.doesNotMatch(said[0]!, /any price/);
	});

	it("is taken as it is where the facts of an earlier version say nothing to answer", async () => {
		const taken = report(answer("T1"));
		assert.deepEqual((await repaired({}, [taken])).report, taken);
	});
});
