// Every kind of card there is, and each of its buttons pressed with words in the field: they reach an agent, or the button
// takes none, or they are kept in the history alone, and `docs/work.md` says so. `Shop` fails for a card that isn't here.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it, type TestContext } from "node:test";
import { NO_TIME } from "@earendil-works/pi-roam/v1";
import { TOLD_THE_AUTHOR } from "../engine/own-words.ts";
import type { CardAnswer, Loop, TickOutput } from "../engine/shapes.ts";
import { takesNoWords } from "../question.ts";
import { setupCard } from "../setup-card.ts";
import { SIGN_IN_CARD } from "../sign-in-card.ts";
import { KNOWN_CARDS } from "./engine/known-cards.ts";
import { by, COLLEAGUE, HEAD_2, OUTSIDER } from "./engine/played-github.ts";
import { PASSED, PublicShop } from "./engine/public-shop.ts";
import { CHANGES, PASS, Shop } from "./engine/shop.ts";

const WORDS = "Round the total up, please.";
const NOTHING_TO_DO = { kind: "nothing to do", reason: "gift.py has it already." };
const HOLE = { ...CHANGES, findings: [{ text: "The login logs the password.", private: true, blocking: true }] };

/** What becomes of words that go along with a button. */
type Fate = "read" | "refused" | "kept";
/** `work` is what the card is about, once `loop` has asked. */
type Asked = { readonly shop: Shop; readonly loop: Loop; readonly work: 7 | 12 };

async function reviewed(test: TestContext, report: typeof HOLE | typeof PASS, author = {}): Promise<Asked> {
	const shop = new Shop(test);
	shop.addPull(author);
	await shop.tick("review");
	await shop.finish("review", 12, report);
	return { shop, loop: "ship", work: 12 };
}

/** An issue whose agent ended with `report`. */
async function built(test: TestContext, report: object | null, change = {}): Promise<Asked> {
	const shop = new Shop(test);
	shop.addIssue();
	await shop.tick("code");
	await shop.finish("code", 7, report as never, change);
	return { shop, loop: "code", work: 7 };
}

const CARDS: Readonly<
	Record<string, { readonly ask: (test: TestContext) => Promise<Asked>; readonly fates: readonly Fate[] }>
> = {
	"outsider: Yes, go ahead | No": {
		ask: async (test) => {
			const shop = new Shop(test);
			shop.addIssue(by(OUTSIDER, "Lower the total."));
			await shop.tick("code");
			return { shop, loop: "code", work: 7 };
		},
		fates: ["read", "kept"],
	},
	"merge: Merge | Not now": {
		ask: async (test) => {
			const asked = await reviewed(test, PASS);
			await asked.shop.tick("ship");
			return asked;
		},
		fates: ["refused", "read"],
	},
	"stuck: Try again | Leave it": { ask: (test) => built(test, null, { ended: "stopped" }), fates: ["read", "kept"] },
	"stuck: Leave it | Try again": {
		ask: (test) => built(test, NOTHING_TO_DO),
		fates: ["kept", "read"],
	},
	"stuck: Send it | Leave it": {
		ask: async (test) => {
			const shop = new PublicShop(test);
			shop.no = { kind: "asks", why: "it changes .github/workflows/test.yml" };
			await shop.build();
			await shop.tick("review");
			await shop.finish("review", 7, PASSED);
			return { shop, loop: "review", work: 7 };
		},
		fates: ["refused", "kept"],
	},
	"stuck: Let an agent repair it | Leave it": { ask: (test) => reviewed(test, HOLE), fates: ["read", "kept"] },
	// The review of what its author makes of it gets them.
	"stuck: I told its author | Leave it": {
		ask: async (test) => ({
			...(await reviewed(test, HOLE, { ...by(COLLEAGUE), headRefName: "voucher" })),
			loop: "review",
		}),
		fates: ["read", "kept"],
	},
	"stuck: Close it | Leave it": {
		ask: async (test) => {
			const shop = new Shop(test);
			shop.addPull({ changedFiles: 0 });
			await shop.tick("review");
			return { shop, loop: "review", work: 12 };
		},
		fates: ["kept", "kept"],
	},
};

const saidIn = ({ actions }: TickOutput) =>
	actions.some((action) => action.type === "start" && JSON.stringify(action.facts.person_says ?? "").includes(WORDS));

/** Whether an agent gets the words that came with `choice`, now or once its author pushed. The history has them always. */
async function isRead({ shop, loop, work }: Asked, card: CardAnswer["card"], choice: string): Promise<boolean> {
	const heard = await shop.tick(loop, { answers: [{ key: `acme/shop#${work}`, card, answer: choice, words: WORDS }] });
	assert.ok(heard.steps.some(({ words }) => words === WORDS));
	const pull = shop.pulls.get(12);
	if (choice === TOLD_THE_AUTHOR && pull !== undefined) shop.push(pull, HEAD_2);
	const later = [heard];
	for (const each of ["code", "ship", "review"] as const) later.push(await shop.tick(each));
	return later.some(saidIn);
}

describe("words that go along with a button", () => {
	it("are looked at here for every card there is", () => {
		assert.deepEqual(new Set(Object.keys(CARDS)), new Set(KNOWN_CARDS));
	});

	for (const [name, { ask, fates }] of Object.entries(CARDS)) {
		const [card, said] = name.split(": ") as ["merge" | "outsider" | "stuck", string];
		const choices = said.split(" | ");
		const input = { card, repository: "acme/shop", text: "?", choices, links: [] };
		for (const [index, choice] of choices.entries()) {
			const fate = fates[index];
			it(`are ${fate} with “${choice}” of “${name}”`, async (t) => {
				const isRefused = takesNoWords(input, choice);
				const isGiven = !isRefused && (await isRead(await ask(t), card, choice));
				assert.deepEqual([isRefused, isGiven], [fate === "refused", fate === "read"]);
			});
		}
	}

	it("go to the agent that repairs a setup, and its other buttons take none", () => {
		const failed = { cause: "No room.", base: "", why: "No room.", at: NO_TIME };
		const { choices } = setupCard("acme/shop", failed, undefined);
		const input = { card: "stuck" as const, repository: "acme/shop", text: "?", choices, links: [] };
		assert.deepEqual(
			choices.map((choice) => takesNoWords(input, choice)),
			[false, true, true],
		);
	});

	it("have no field where there is one choice: that is the sign-in's alone", () => {
		assert.equal(SIGN_IN_CARD.choices.length, 1);
	});

	it("are said to be kept in the history alone wherever that is so", async () => {
		const docs = await readFile(new URL("../../../docs/work.md", import.meta.url), "utf8");
		const says = /With ("[^.]+) your words are\s+kept in the history/.exec(docs)?.[1] ?? "";
		const named = [...says.matchAll(/"([^"]+)"/g)].map(([, choice]) => choice);
		const kept = Object.entries(CARDS).flatMap(([name, { fates }]) =>
			name
				.split(": ")[1]!
				.split(" | ")
				.filter((_, index) => fates[index] === "kept"),
		);
		assert.deepEqual(new Set(named), new Set(kept));
	});
});
