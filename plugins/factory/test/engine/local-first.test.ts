// In a public repository nothing goes to GitHub before somebody who wrote none of it has read it here.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { MOST_ROUNDS } from "../../engine/case-repairs.ts";
import { Trouble } from "../../engine/trouble.ts";
import { git, openOrigin } from "./played-git.ts";
import { HEAD_1 } from "./played-github.ts";
import { BUILT, FOUND, PASSED, PublicShop } from "./public-shop.ts";
import { kinds, PASS, Shop, startOf } from "./shop.ts";

describe("what an agent built in a public repository", () => {
	it("waits here for its review, and GitHub hears nothing of it", async (t) => {
		const shop = new PublicShop(t);
		await shop.build();

		assert.equal(shop.item(7).state, "built");
		assert.equal(
			shop.item(7).note,
			"Handed in. It is read here before anything of it goes to GitHub. Waits for Reviewing.",
		);
		assert.deepEqual([shop.writes, shop.sent], [[], []]);
		const { env, facts } = shop.started.get("acme/shop#7")!;
		assert.deepEqual([facts.sent_by_factory, env.GH_TOKEN, env.GIT_SSH_COMMAND], [true, "", "false"]);
	});

	it("says so where nobody reviews, since Reviewing is off", async (t) => {
		const shop = new PublicShop(t);
		shop.loopsOn = ["code", "ship"];
		await shop.build();

		assert.match(shop.item(7).note, /Waits, since Reviewing is switched off\.$/);
	});

	it("is reviewed at exactly the commit that would be sent, with the title and the text it would have", async (t) => {
		const shop = new PublicShop(t);
		await shop.build();

		const start = startOf(await shop.tick("review"));

		const { commit, text } = shop.item(7).unsent!;
		assert.deepEqual([start.task, start.head, start.key], ["review", commit, "acme/shop#7"]);
		const { title, body, number, read_first } = start.facts;
		assert.deepEqual(
			{ title, body, number, read_first },
			{ title: BUILT.title, body: text, number: null, read_first: true },
		);
		assert.equal(text, "Customers can give one.\n\nCloses #7");
	});

	it("goes out once that review passed: this commit, then its pull request, and nobody reviews it again", async (t) => {
		const shop = new PublicShop(t);
		shop.settings = { ...shop.settings, merge: "by-itself" };
		await shop.build();
		await shop.tick("review");
		const read = shop.item(7).unsent!.commit!;
		await shop.finish("review", 7, PASSED);

		assert.deepEqual(shop.sent, [read]);
		assert.deepEqual([shop.item(7).state, shop.item(7).unsent, shop.item(7).sent], ["proposed", null, read]);
		assert.deepEqual(kinds(await shop.tick("review")), []);
		assert.equal(shop.item(12).state, "ready");
		await shop.tick("ship");
		assert.equal(shop.item(12).state, "merged");
	});

	it("says one sentence about its review on GitHub, and nothing that the reviewer wrote", async (t) => {
		const shop = new PublicShop(t);
		await shop.build();
		await shop.tick("review");
		await shop.finish("review", 7, {
			...PASSED,
			summary: "Peter's shop in Graz sells it.",
			findings: [{ text: "Nicer names.", blocking: false }],
		});
		await shop.tick("review");
		await shop.tick("ship");

		const [review] = shop.writes.filter(({ path }) => String(path).endsWith("/reviews"));
		assert.match(String(review?.body), /^The factory reviewed [0-9a-f]{7}: nothing to change\.\n\n<!--/);
		assert.doesNotMatch(shop.public, /Graz|Nicer/);
	});

	it("has all that was found with the step in which its review ended, what is private, too", async (t) => {
		const shop = new PublicShop(t);
		await shop.build();
		await shop.tick("review");
		const findings = [
			...FOUND.findings,
			{ text: "The key is in the log.", file: "src/log.py", line: 4, blocking: true, private: true },
		];
		const { steps } = await shop.finish("review", 7, { ...FOUND, findings });

		assert.deepEqual(steps.find(({ to }) => to === "findings")?.found, [
			"src/cart.py:12: An empty cart costs €-5.00.",
			"src/cart.py: “total” would be a clearer name.",
			"src/log.py:4: The key is in the log.",
		]);
	});

	it("is repaired here as often as it takes, and only the last commit goes out", async (t) => {
		const shop = new PublicShop(t);
		await shop.build();
		await shop.tick("review");
		await shop.finish("review", 7, FOUND);
		assert.equal(shop.item(7).state, "findings");

		const repair = startOf(await shop.tick("ship"));
		const [finding] = repair.facts.findings as { thread: string; comments: { text: string }[] }[];
		assert.equal(finding?.comments[0]?.text, "An empty cart costs €-5.00.");
		shop.written = "two";
		await shop.finish("ship", 7, { answers: [{ thread: finding!.thread, text: "It is never empty here." }] });
		assert.deepEqual([shop.item(7).state, shop.item(7).rounds], ["built", 1]);

		const again = startOf(await shop.tick("review"));
		assert.match(JSON.stringify(again.facts.findings), /It is never empty here/);
		await shop.finish("review", 7, PASSED);
		assert.equal(shop.sent.length, 1);
		assert.equal(shop.sent[0], again.head);
		assert.doesNotMatch(shop.public, /empty/);
	});

	it("steps aside after its rounds, with nothing of it on GitHub", async (t) => {
		const shop = new PublicShop(t);
		await shop.build();
		for (let round = 1; round <= MOST_ROUNDS + 1; round++) {
			await shop.tick("review");
			await shop.finish("review", 7, FOUND);
			await shop.tick("ship");
			shop.written = `round ${round}`;
			if (shop.item(7).state === "fixing") await shop.finish("ship", 7, { answers: [] });
		}

		assert.deepEqual([shop.item(7).state, shop.writes, shop.sent], ["aside", [], []]);
		assert.match(shop.item(7).note, new RegExp(`^After ${MOST_ROUNDS} rounds of repairs it still isn't ready`));
	});

	it("that was pushed already, by an agent from before the factory kept it here, is read and gets its pull request", async (t) => {
		const shop = new PublicShop(t);
		shop.onRemote = HEAD_1;
		await shop.build(HEAD_1);
		assert.deepEqual([shop.item(7).state, shop.item(7).head], ["built", HEAD_1]);

		await shop.tick("review");
		const { steps } = await shop.finish("review", 7, PASSED);
		assert.deepEqual([shop.item(7).state, shop.sent, shop.pulls.size], ["proposed", [], 1]);
		assert.equal(steps.at(-1)?.note, "It passed its review here, and is sent to GitHub now.");
	});

	it("is read again, and not sent, where its text changed after the review began", async (t) => {
		const shop = new PublicShop(t);
		await shop.build();
		await shop.tick("review");
		shop.items = shop.items.map((item) =>
			item.unsent === null ? item : { ...item, unsent: { ...item.unsent, title: "Something else" } },
		);
		await shop.finish("review", 7, PASSED);
		assert.deepEqual([shop.item(7).state, shop.sent, shop.writes], ["built", [], []]);

		const { title } = startOf(await shop.tick("review")).facts;
		assert.equal(title, "Something else");
		await shop.finish("review", 7, PASSED);
		assert.equal(shop.sent.length, 1);
	});

	it("goes out whole after a stop between the push and the pull request, and nothing twice", async (t) => {
		const shop = new PublicShop(t);
		await shop.build();
		await shop.tick("review");
		shop.refusals = { "repos/acme/shop/pulls": { stderr: "gh: Bad Gateway (HTTP 502)" } };
		await assert.rejects(shop.finish("review", 7, PASSED), { retry: true });
		assert.deepEqual([shop.sent.length, shop.pulls.size, shop.item(7).state], [1, 0, "reviewing"]);

		shop.refusals = {};
		await shop.finish("review", 7, PASSED);
		assert.deepEqual([new Set(shop.sent).size, shop.pulls.size, shop.item(7).state], [1, 1, "proposed"]);
	});

	it("is made once git can be reached again, from what was handed in: no agent builds it a second time", async (t) => {
		const shop = new PublicShop(t);
		const { makeCommit } = shop.hands!;
		const full = () => Promise.reject(new Trouble("git said: the disk is full"));
		shop.hands = { ...shop.hands!, makeCommit: full };
		await shop.build();
		assert.equal(shop.item(7).state, "aside");
		assert.match(shop.item(7).note, /^git said: the disk is full/);
		assert.deepEqual(kinds(await shop.tick("review")), []);

		shop.hands = { ...shop.hands, makeCommit };
		shop.minutesATick = 6 * 60;
		await shop.tick("code");
		assert.equal(shop.item(7).state, "built");
		assert.equal(startOf(await shop.tick("review")).facts.title, BUILT.title);
		await shop.finish("review", 7, PASSED);
		assert.equal(shop.sent.length, 1);
	});

	it("is built again where nothing was committed, and steps aside the second time", async (t) => {
		const shop = new PublicShop(t);
		shop.addIssue();
		shop.written = null;
		await shop.tick("code");
		await shop.finish("code", 7, BUILT);
		assert.deepEqual([shop.item(7).state, shop.item(7).tries, shop.item(7).unsent], ["found", 1, null]);
		await shop.tick("code");
		await shop.finish("code", 7, BUILT);

		assert.equal(shop.item(7).state, "aside");
	});

	it("is closed with its issue, and nothing goes out any more", async (t) => {
		const shop = new PublicShop(t);
		await shop.build();
		await shop.tick("review");
		shop.issues.get(7)!.open = false;
		const { actions } = await shop.tick("code");

		assert.deepEqual([shop.item(7).state, shop.item(7).unsent], ["closed", null]);
		assert.ok(actions.some(({ type }) => type === "stop"));
	});
});

describe("the four questions of its review", () => {
	const told = {
		owner: [],
		examples: [{ what: "a real customer's name", file: "test/cart.py", line: 3 }],
		weakness: [],
		unread: [],
	};

	it("have to be answered, or it has not passed", async (t) => {
		const shop = new PublicShop(t);
		await shop.build();
		await shop.tick("review");
		await shop.finish("review", 7, PASS);

		assert.deepEqual([shop.item(7).state, shop.item(7).tries, shop.sent], ["reviewing", 1, []]);
	});

	it("hold it back with a single answer, also where the verdict is a pass", async (t) => {
		const shop = new PublicShop(t);
		await shop.build();
		await shop.tick("review");
		await shop.finish("review", 7, { ...PASSED, tells: told });
		assert.deepEqual([shop.item(7).state, shop.item(7).tries, shop.sent], ["reviewing", 1, []]);
	});

	it("give the repair what is to go, and where", async (t) => {
		const shop = new PublicShop(t);
		await shop.build();
		await shop.tick("review");
		await shop.finish("review", 7, { ...FOUND, tells: told });
		const { facts } = startOf(await shop.tick("ship"));

		assert.match(JSON.stringify(facts.findings), /test\/cart\.py.*a real customer's name/);
	});
});

describe("the factory's own look", () => {
	it("finds what must not go out before a reviewer is asked, and an agent takes it out", async (t) => {
		const shop = new PublicShop(t);
		shop.no = { kind: "refused", why: "It holds the word “Initech”." };
		await shop.build();
		assert.equal(shop.item(7).state, "findings");
		shop.no = null;
		shop.written = "two";
		const { facts } = startOf(await shop.tick("ship"));
		assert.match(JSON.stringify(facts.findings), /Initech/);
		await shop.finish("ship", 7, { answers: [] });

		assert.equal(shop.item(7).state, "built");
	});

	it("tells the reader of a plain word that is a name here only where it stands, and of no other", async (t) => {
		const shop = new PublicShop(t);
		const mine = (name: string) => ({
			full_name: name,
			permissions: { push: true },
			private: true,
			archived: false,
			fork: false,
			html_url: "",
		});
		shop.rest["user/repos?affiliation=owner,collaborator,organization_member&per_page=100"] = [
			[mine("acme/moonlight"), mine("acme/sunflower")],
		];
		shop.addIssue();
		await shop.tick("code");
		await shop.finish("code", 7, { ...BUILT, text: "Shows moonlight on the card." });
		const { facts } = startOf(await shop.tick("review"));

		assert.deepEqual(facts.known_words, ["moonlight: the text"]);
		assert.doesNotMatch(JSON.stringify(facts), /sunflower/);
		assert.ok(shop.words.includes("acme/moonlight"));

		const other = new PublicShop(t);
		await other.build();
		assert.equal("known_words" in startOf(await other.tick("review")).facts, false);
	});

	for (const [where, change] of [
		["title", { title: "As in moonlight-books" }],
		["text", { text: "Works like acme/moonlight-books." }],
	] as const)
		it(`looks for what the machine knows in the ${where}, too, and once more right before the sending`, async (t) => {
			const mine = {
				full_name: "acme/moonlight-books",
				permissions: { push: true },
				private: true,
				archived: false,
				fork: false,
				html_url: "",
			};
			const all = "user/repos?affiliation=owner,collaborator,organization_member&per_page=100";
			const shop = new PublicShop(t);
			shop.rest[all] = [[mine]];
			shop.addIssue();
			await shop.tick("code");
			await shop.finish("code", 7, { ...BUILT, ...change });
			assert.deepEqual([shop.item(7).state, shop.writes], ["findings", []]);
			const { unsent, ...onTheBoard } = shop.item(7);
			assert.match(JSON.stringify(unsent!.found), /moonlight-books/, "whoever takes it out has to know it");
			assert.doesNotMatch(JSON.stringify([onTheBoard.note, onTheBoard.whyAside, shop.logged]), /moonlight-books/);

			const later = new PublicShop(t);
			later.addIssue();
			await later.tick("code");
			await later.finish("code", 7, { ...BUILT, ...change });
			await later.tick("review");
			later.rest[all] = [[mine]];
			await later.finish("review", 7, PASSED);
			assert.deepEqual([later.item(7).state, later.writes, later.sent], ["findings", [], []]);
		});

	it("has a private word in the title taken out by a repair with a new one, which goes out with it", async (t) => {
		const shop = new PublicShop(t);
		shop.settings = { ...shop.settings, privateWords: ["Initech"] };
		shop.addIssue();
		await shop.tick("code");
		await shop.finish("code", 7, { ...BUILT, title: "Do it as Initech does" });
		const { facts } = startOf(await shop.tick("ship"));
		assert.match(JSON.stringify(facts.findings), /The title that is to stand on GitHub holds the word “Initech”/);
		await shop.finish("ship", 7, { answers: [], title: "Add a\ngift card" });
		assert.equal(shop.item(7).state, "built");

		assert.equal(startOf(await shop.tick("review")).facts.title, "Add a gift card");
		await shop.finish("review", 7, PASSED);
		assert.deepEqual([shop.sent.length, shop.pulls.get(12)?.title], [1, "Add a gift card"]);
		assert.doesNotMatch(shop.public, /Initech/);
	});

	it("holds the title and the text to the same", async (t) => {
		const shop = new PublicShop(t);
		shop.settings = { ...shop.settings, privateWords: ["Initech"] };
		shop.addIssue();
		await shop.tick("code");
		await shop.finish("code", 7, { ...BUILT, text: "As Initech asked for." });

		assert.deepEqual([shop.item(7).state, shop.writes], ["findings", []]);
	});

	it("asks a person for what only they may send, once it passed, and a yes sends exactly that", async (t) => {
		const shop = new PublicShop(t);
		shop.no = { kind: "asks", why: "it changes .github/workflows/test.yml" };
		await shop.build();
		await shop.tick("review");
		const { actions } = await shop.finish("review", 7, PASSED);
		const card = actions.find(({ type }) => type === "ask");
		assert.ok(card?.type === "ask");
		assert.match(
			card.text,
			/was read here and passed\. If you do nothing, it stays on this machine\. Only a person may send it to GitHub: it changes \.github\/workflows\/test\.yml\./,
		);
		assert.deepEqual([shop.item(7).state, shop.sent, card.choices], ["stuck", [], ["Send it", "Leave it"]]);

		await shop.answer("review", 7, "stuck", "Send it");
		assert.deepEqual([shop.item(7).state, shop.sent.length], ["proposed", 1]);
	});

	it("sends nothing for words without the button: they are repaired, read, and asked about again", async (t) => {
		const shop = new PublicShop(t);
		shop.no = { kind: "asks", why: "it changes .github/workflows/test.yml" };
		await shop.build();
		await shop.tick("review");
		await shop.finish("review", 7, PASSED);
		const words = "No, first pin the action to a commit.";
		await shop.tick("review", { answers: [{ key: "acme/shop#7", card: "stuck", answer: "", words }] });
		assert.deepEqual([shop.item(7).state, shop.sent], ["findings", []]);

		const { facts } = startOf(await shop.tick("ship"));
		assert.deepEqual(facts.person_says, [words]);
		shop.written = "pinned";
		await shop.finish("ship", 7, { answers: [] });
		await shop.tick("review");
		const { actions } = await shop.finish("review", 7, PASSED);
		assert.deepEqual([kinds({ actions } as never), shop.item(7).state, shop.sent], [["ask"], "stuck", []]);

		await shop.answer("review", 7, "stuck", "Send it");
		assert.equal(shop.sent.length, 1);
	});

	it("has it read anew, and sends nothing, for a yes that isn't on that card", async (t) => {
		const shop = new PublicShop(t);
		shop.no = { kind: "asks", why: "it changes .github/workflows/test.yml" };
		await shop.build();
		await shop.tick("review");
		await shop.finish("review", 7, PASSED);
		await shop.answer("review", 7, "stuck", "Try again");
		assert.deepEqual([shop.item(7).state, shop.sent], ["reviewing", []]);
		const { actions } = await shop.finish("review", 7, PASSED);

		assert.deepEqual([kinds({ actions } as never), shop.sent], [["ask"], []]);
	});

	it("asks at once, before anybody reads it, about what can never be sent; a yes has an agent take it out", async (t) => {
		const shop = new PublicShop(t);
		shop.no = { kind: "never", why: "film.mp4 is kept with Git LFS." };
		shop.addIssue();
		await shop.tick("code");
		const { actions } = await shop.finish("code", 7, BUILT);
		const card = actions.find(({ type }) => type === "ask");
		assert.match(
			card?.type === "ask" ? card.text : "",
			/is stuck\. [^\n]* by itself\. film\.mp4 is kept with Git LFS\./,
		);
		assert.deepEqual([shop.item(7).state, kinds(await shop.tick("review"))], ["stuck", []]);

		await shop.answer("code", 7, "stuck", "Try again");
		assert.match(JSON.stringify(startOf(await shop.tick("ship")).facts.findings), /film\.mp4/);
	});

	it("takes a no: it stays here", async (t) => {
		const shop = new PublicShop(t);
		shop.no = { kind: "asks", why: "it changes .github/workflows/test.yml" };
		await shop.build();
		await shop.tick("review");
		await shop.finish("review", 7, PASSED);
		await shop.answer("review", 7, "stuck", "Leave it");
		await shop.tick("code");
		await shop.tick("review");

		assert.deepEqual([shop.item(7).state, shop.sent, shop.writes], ["declined", [], []]);
	});
});

it("with real git: one commit goes out, and nothing of what the agent wrote on the way", async (t) => {
	const shop = new Shop(t, { realGit: true });
	openOrigin(shop);
	const way = `[url "${shop.folder}/acme/"]\n\tinsteadOf = https://github.com/acme/\n`;
	writeFileSync(join(shop.folder, "gitconfig"), way);
	shop.repository.isPrivate = false;
	shop.addIssue();
	const { folder } = startOf(await shop.tick("code"));
	for (const [text, message] of [
		["for Peter in Graz", "Peter calls every day"],
		["a gift card", "Second try"],
	] as const) {
		writeFileSync(join(folder, "gift.txt"), text);
		git(folder, "add", ".");
		git(folder, "commit", "--quiet", "-m", message);
	}
	await shop.finish("code", 7, BUILT);
	const review = startOf(await shop.tick("review"));
	assert.equal(git(review.folder, "log", "--format=%s", "origin/main..HEAD"), "Add a gift card");
	assert.equal(git(shop.origin, "branch", "--list"), "* main");

	await shop.finish("review", 7, PASSED);
	assert.equal(git(shop.origin, "rev-parse", "factory/7-add-a-gift-card"), review.head);
	const all = git(shop.origin, "log", "--all", "-p", "--format=%an <%ae> %s%n%b");
	assert.match(all, /Add a gift card[\s\S]*\+a gift card/);
	assert.doesNotMatch(all, /Graz|Peter|Second/);
	assert.equal(shop.pulls.get(12)?.title, "Add a gift card");
});

it("with real git: a private word is held, and the repair is told in which line it stands", async (t) => {
	const shop = new Shop(t, { realGit: true });
	openOrigin(shop);
	writeFileSync(
		join(shop.folder, "gitconfig"),
		`[url "${shop.folder}/acme/"]\n\tinsteadOf = https://github.com/acme/\n`,
	);
	shop.repository.isPrivate = false;
	shop.settings = { ...shop.settings, privateWords: ["Initech"] };
	shop.addIssue();
	const { folder } = startOf(await shop.tick("code"));
	writeFileSync(join(folder, "gift.txt"), "a gift card\nas for Initech\n");
	git(folder, "add", ".");
	git(folder, "commit", "--quiet", "-m", "Gift card");
	await shop.finish("code", 7, BUILT);

	assert.equal(shop.item(7).state, "findings");
	assert.match(shop.item(7).unsent!.found[0]!.text, /Initech.*It stands in gift\.txt:2\.$/);
	assert.doesNotMatch(shop.logged.join("\n"), /Initech/);
});
