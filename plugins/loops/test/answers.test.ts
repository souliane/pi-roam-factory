// A person answers a loop's card, on a real server with the scripted model: what the session gets, what comes back, and
// that nothing of it is lost or happens twice.
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
	BACKGROUND_CONTEXT as context,
	Request,
	type SessionId,
	type Static,
	until,
	Workspace,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { DocumentKind } from "@earendil-works/pi-roam/v1/markdown-documents";
import { within } from "@earendil-works/pi-roam/v1/testing";
import { archiveSession } from "../../shared/session-end.ts";
import { comes } from "../../shared/test/comes.ts";
import { LoopsAnywhere } from "../contract.server.ts";
import type { LoopNews } from "../contract.ts";
import { type At, handIn, resultsOf, type Step, textOf, World } from "./kit.ts";

let world: World;
beforeEach(async () => {
	world = await World.open();
});
afterEach(async () => {
	assert.deepEqual(world?.server.errors, []);
	await world?.close();
});

type Card = Awaited<ReturnType<World["cards"]>>[number];
type Input = Static<typeof LoopNews.input>;
const inputOf = (card: Card) => card.input as Input;

const FOUND = {
	title: "Two totals are wrong",
	text: "1. The cart.\n2. The bill.",
	suggestions: ["Fix the first one", "Tell me more"],
};
const FIXED = {
	title: "The cart is right again",
	text: "I opened a pull request.",
	link: "https://github.com/acme/shop/pull/12",
	suggestions: ["Now the second"],
};
const LEAD = "From the suggestions on the card I chose: ";

const answer = (card: Card, given: { readonly suggestion?: string; readonly words?: string }) =>
	world.as(async (ctx) => (await ctx.get(Request, { request: card.request })).answer!({ answer: given }, ctx));

/** A loop that ran once with `steps`, and its card. */
async function told(steps: readonly Step[]) {
	const at = await world.loop(steps);
	const loop = await world.ran(at);
	const [card] = await world.cards(1);
	return { at, loop, card: card! };
}

/** The card that comes after `before`. */
const next = (before: Card): Promise<Card> =>
	comes("the next card", async () => {
		const [card] = await world.cards(1);
		return card!.request !== before.request && card!;
	});

/** What the session was told by the person, as it has it. */
async function saidIn(session: SessionId, words: string): Promise<readonly string[]> {
	const entries = await world.transcript(session, words, (now) => now.some((entry) => textOf(entry).includes(words)));
	return entries.map(textOf).filter((text) => text.includes(words));
}

describe("an answer on a card", () => {
	it("goes to the session of that run with what it is about, and what came of it is the next card", async () => {
		const { at, loop, card } = await told([handIn(FOUND), "Done.", handIn(FIXED), "Done.", handIn(FOUND), "Done."]);
		assert.deepEqual(inputOf(card).suggestions, FOUND.suggestions);

		await answer(card, { suggestion: "Fix the first one", words: "Keep the old name." });

		const back = await next(card);
		const { said, link, suggestions, session, document, text } = inputOf(back);
		assert.deepEqual(
			{ said, link, suggestions, session, document, text },
			{
				said: FIXED.text,
				link: FIXED.link,
				suggestions: FIXED.suggestions,
				session: loop.session,
				document: null,
				text: FIXED.title,
			},
		);
		const [message, ...more] = await saidIn(loop.session!, LEAD);
		assert.equal(more.length, 0);
		assert.match(message!, /Keep the old name\.\n\nFrom the suggestions on the card I chose: “Fix the first one”/);
		assert.match(message!, /"title": "Two totals are wrong"/);
		assert.match(message!, /goes before the loop's instruction/);
		assert.deepEqual(await world.seen(at, "the loop", () => true), loop, "the loop's line knows nothing of it");

		await answer(back, { suggestion: "Now the second" });
		assert.equal(inputOf(await next(back)).session, loop.session);
		assert.equal(await world.sessions(), 1);
	});

	it("is given to no later run, and its session stays", async () => {
		const { at, loop, card } = await told([handIn(FOUND), "Done.", handIn(FIXED), "Done."]);
		await answer(card, { words: "Fix both." });
		await answer(await next(card), {});
		await world.cards(0);

		const later = await world.ran(at);

		const [brief] = await saidIn(later.session!, "Your last results");
		assert.match(brief!, /Two totals are wrong/);
		assert.doesNotMatch(brief!, /The cart is right again/);
		await world.ran(at);
		await world.becomes(later.session!, "archived");
		assert.equal(await world.stateOf(loop.session!), "live");
	});

	it("arrives once, and one card comes, though the server starts anew before and meanwhile", async () => {
		const { loop, card } = await told([
			handIn(FOUND),
			"Done.",
			{ tool: "bash", input: { command: "sleep 4" } },
			handIn(FIXED),
			"Done.",
		]);
		const both = await Promise.allSettled([
			answer(card, { words: "Fix both." }),
			answer(card, { words: "Fix both." }),
		]);
		assert.ok(both.some(({ status }) => status === "fulfilled"));
		await world.restart();
		await saidIn(loop.session!, "Fix both.");
		await world.restart();

		assert.equal(inputOf(await next(card)).text, FIXED.title);
		assert.equal((await saidIn(loop.session!, "Fix both.")).length, 1);
		assert.equal((await world.cards(1)).length, 1);
	});

	it("whose session is gone starts a new one, held in like the first, with the result", async () => {
		const { loop, card } = await told([handIn(FOUND), "Done."]);
		await archiveSession(world.server.host, loop.session!, context);

		await answer(card, { suggestion: "Tell me more" });

		const { session } = inputOf(await next(card));
		assert.notEqual(session, loop.session);
		const [message] = await saidIn(session!, LEAD);
		assert.match(message!, /1\. The cart\.\\n2\. The bill\./);
		assert.doesNotMatch(message!, /Read the news\./);
		const [isHeldIn, isOurs] = await world.server.host.root(async (ctx) => {
			const place = await ctx.get(Workspace, { workspace: session! });
			const { present, ...info } = (await until(place.info, () => true, ctx)) as {
				present: boolean;
				showsThings: boolean;
			};
			return [
				present && !info.showsThings,
				await (await ctx.get(LoopsAnywhere, {})).started({ session: session! }, ctx),
			];
		}, context);
		assert.deepEqual([isHeldIn, isOurs], [true, true]);
		assert.equal(await world.stateOf(session!), "live");
	});

	it("leaves open what a person has opened for that session since", async () => {
		const { loop, card } = await told([handIn(FOUND), "Done.", "You're welcome.", handIn(FIXED), "Done."]);
		await world.say(loop.session!, "Thank you.");
		await saidIn(loop.session!, "You're welcome.");
		const showsThings = (change: boolean) =>
			world.as(async (ctx) => {
				const place = await ctx.get(Workspace, { workspace: loop.session! });
				await until(place.state, () => withTicks(place, "hide") !== undefined, within("Hide there", ctx));
				if (change) await withTicks(place, "hide")!.setShowsThings({ shown: true }, ctx);
				const info = await until(
					place.info,
					(now) => !change || (now as { showsThings: boolean }).showsThings,
					ctx,
				);
				return (info as { showsThings: boolean }).showsThings;
			});
		assert.equal(await showsThings(true), true);

		await answer(card, { words: "Fix both." });

		await next(card);
		assert.equal(await showsThings(false), true);
	});

	it("comes back as a document where it is long", async () => {
		const text = `${"A long story. ".repeat(100)}The end.`;
		const { card } = await told([handIn(FOUND), "Done.", handIn({ title: "All of it", text }), "Done."]);
		await answer(card, { suggestion: "Tell me more" });
		const { document, said } = inputOf(await next(card));
		assert.equal(said, undefined);
		const read = await world.as(async (ctx) => {
			const held = await ctx.get(DocumentKind.contract, { workspace: world.pi, thing: document! });
			await until(held.state, () => held.readText !== undefined, within("the document", ctx));
			return held.readText!({}, ctx);
		});
		assert.equal(read.markdown, text);
	});

	it("comes back with the agent's last words where it forgot to hand in, and nothing is taken after that", async () => {
		const { card } = await told([handIn(FOUND), "Done.", "It was the rounding.", handIn(FIXED), "Oh."]);
		await answer(card, { words: "Why?" });
		const back = await next(card);
		const { text, said, session, suggestions } = inputOf(back);
		assert.deepEqual(
			[text, said, suggestions],
			["Its session ended without handing in a result. Its last answer:", "It was the rounding.", []],
		);
		assert.equal(inputOf(back).asks, false);
		await world.say(session!, "Hand it in.");
		const entries = await world.transcript(session!, "the refusal", (now) => resultsOf(now).length === 2);
		assert.match(resultsOf(entries)[1]!, /nothing more is taken/);
		assert.equal((await world.cards(1))[0]!.request, back.request);
	});

	it("is taken about a run that failed, whose session is told what failed", async () => {
		const { loop, card } = await told(["I forgot.", handIn(FIXED), "Done."]);
		assert.deepEqual([inputOf(card).suggestions, inputOf(card).asks], [[], false]);
		await answer(card, { words: "Hand it in now." });
		await next(card);
		const [message] = await saidIn(loop.session!, "Hand it in now.");
		assert.match(message!, /"title": "Its session ended without handing in a result\."/);
	});

	it("that is only “Seen” is sent to nobody", async () => {
		const { loop, card } = await told([handIn(FOUND), "Done."]);
		const before = (await world.transcript(loop.session!, "its work", (now) => now.length > 0)).length;
		await answer(card, {});
		await world.cards(0);
		await new Promise((done) => setTimeout(done, 2000));
		assert.equal((await world.transcript(loop.session!, "its work", () => true)).length, before);
		await world.cards(0);
	});

	it("takes no suggestion that isn't on the card", async () => {
		const { card } = await told([handIn(FOUND), "Done."]);
		await assert.rejects(answer(card, { suggestion: "Delete everything" }), /doesn't take that answer/);
		await world.cards(1);
	});
});

describe("a loop that is deleted", () => {
	const remove = ({ list, loop }: At) => world.with(list, (held, ctx) => held.removeLoop!({ loop }, ctx));
	const partsOf = (card: Card) => {
		const { name, text, said, suggestions, asks } = inputOf(card);
		return [name, text, said, suggestions, asks];
	};
	const GONE = [
		"Press review",
		"This loop was deleted, so nobody works on your answer.",
		"Your answer was: Fix both.",
		undefined,
		false,
	];

	it("while its card is open gives the person's words back", async () => {
		const { at, card } = await told([handIn({ ...FOUND, asks: true }), "Done."]);
		await remove(at);
		await answer(card, { words: "Fix both." });
		const back = await next(card);
		assert.deepEqual(partsOf(back), GONE);
		await assert.rejects(answer(back, { words: "Fix both." }), /doesn't take that answer/);
		await answer(back, {});
		await world.cards(0);
	});

	it("while an agent is at the answer does so, too", async () => {
		const { at, loop, card } = await told([
			handIn(FOUND),
			"Done.",
			{ tool: "bash", input: { command: "sleep 60" } },
			"Done.",
		]);
		await answer(card, { words: "Fix both." });
		await saidIn(loop.session!, "Fix both.");
		await remove(at);
		assert.deepEqual(partsOf(await next(card)), GONE);
	});
});

describe("whether a card asks something", () => {
	it("is what was handed in, by the loop's own run and by each that came of an answer", async () => {
		const asking = handIn({ ...FOUND, asks: true });
		const { card } = await told([asking, "Done.", handIn(FIXED), "Done.", asking, "Done."]);
		assert.equal(inputOf(card).asks, true);

		await answer(card, { words: "Fix both." });
		const news = await next(card);
		assert.equal(inputOf(news).asks, false);

		await answer(news, { words: "And the rest?" });
		assert.equal(inputOf(await next(news)).asks, true);
	});

	it("is not so where the work on an answer failed", async () => {
		const { card } = await told([handIn({ ...FOUND, asks: true }), "Done.", ""]);
		await answer(card, { words: "Fix both." });
		const { text, asks } = inputOf(await next(card));
		assert.deepEqual([text, asks], ["Its session ended without handing in a result.", false]);
	});

	it("has to be said with each result", async () => {
		const unsaid = { tool: "souliane__loops__result__hand_in", input: { title: "T", text: "t" } };
		const at = await world.loop([unsaid, handIn(FOUND), "Done."]);
		const { session, failure } = await world.ran(at);
		assert.equal(failure, null);
		const said = resultsOf(await world.transcript(session!, "its tries", (now) => resultsOf(now).length === 2));
		assert.match(said[0]!, /asks/);
		assert.equal((await world.cards(1)).length, 1);
	});
});

it("a suggestion a card can't show as it is, or one too many, is refused with the reason", async () => {
	const refused = (more: object) => handIn({ ...FOUND, ...more });
	const at = await world.loop([
		refused({ suggestions: ["See https://evil.example"] }),
		refused({ suggestions: ["Fix\u200b it"] }),
		refused({ suggestions: ["a", "b", "c", "d"] }),
		refused({ suggestions: ["x".repeat(81)] }),
		refused({ link: "https://user name" }),
		handIn(FOUND),
		"Done.",
	]);
	const { session, failure } = await world.ran(at);
	assert.equal(failure, null);
	const said = resultsOf(await world.transcript(session!, "its tries", (now) => resultsOf(now).length === 6));
	assert.match(said[0]!, /without a link/);
	assert.match(said[1]!, /a sign nobody sees/);
	for (const each of said.slice(2, 4)) assert.match(each, /suggestions/);
	assert.match(said[4]!, /link/);
});

it("the hand-in tool says of the title what the rules say: what the person has to decide comes first", async () => {
	const code = 'return await api("souliane__loops__result__hand_in")';
	const at = await world.loop([{ tool: "codemode", input: { code } }, handIn(FOUND), "Done."]);
	const { session } = await world.ran(at);
	const [docs] = resultsOf(await world.transcript(session!, "the tool's docs", (now) => resultsOf(now).length > 0));
	assert.match(docs!, /`title`: one line: what the person has to decide, or else the most important thing, in plain/);
});
