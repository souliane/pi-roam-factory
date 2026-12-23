// How a factory stands, for an agent a person asks: the text, the tool, and `@Factory` in a message.
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { epochOf } from "@earendil-works/pi-roam/v1";
import { mentionPart, thingMentionType } from "@earendil-works/pi-roam/v1/mentions";
import { loop as ownLoop } from "../../loops/test/sample.ts";
import { type FactoryId, FactoryKind } from "../contract.ts";
import { type Standing, statusText } from "../status-text.ts";
import { issue, nothing, resultsOf, start, textOf, World } from "./kit.ts";
import { ago, item, loops, repository, run } from "./sample.ts";
import { shop } from "./shop.ts";

function standing(change: Partial<Standing> = {}): Standing {
	const { board, ...rest } = shop();
	return { ...rest, board: board.rows, ownLoops: [ownLoop()], ...change };
}

const EMPTY = { pause: null, loops: [], runs: [], repositories: [], board: [], ownLoops: [] };

describe("the text", () => {
	it("says what waits, what failed and what goes on, with links", (t) => {
		const failure = { text: "Nobody is signed in to GitHub on this machine.", at: ago(5), retry: true };
		const runs = [...standing().runs, run("ship", { repository: "acme/labels", failure })];
		t.assert.snapshot(statusText(standing({ runs })).split("\n"));
	});

	it("says why everything stands still, and that nothing is there yet", (t) => {
		const off = loops().map((loop) => ({ ...loop, on: false }));
		t.assert.snapshot([
			statusText({ ...EMPTY, loops: off }),
			statusText(
				standing({
					board: [],
					repositories: [],
					runs: [],
					pause: { text: "The allowance is used up.", until: epochOf(Date.UTC(2026, 11, 22, 18)) },
				}),
			),
		]);
	});

	it("counts what is too much to list, and never links to anything but a web page", () => {
		const board = Array.from({ length: 30 }, (_, i) => item(i + 1, "stuck", { url: "javascript:alert(1)" }));
		const text = statusText({ ...EMPTY, repositories: [repository("acme/shop")], board });
		assert.match(text, /\(30\)[\s\S]*- and 10 more/);
		assert.doesNotMatch(text, /javascript/);
	});

	it("names a loop of one's own that brought nothing", () => {
		const failed = ownLoop({ name: "Press review", failure: { text: "It handed in no result.", at: ago(3) } });
		assert.match(statusText({ ...EMPTY, ownLoops: [failed] }), /- Press review: It handed in no result\./);
	});
});

describe("on a real server", () => {
	let world: World;
	beforeEach(async () => {
		world = await World.open();
	});
	afterEach(async () => {
		await world?.close();
	});

	const statusOf = (factory: FactoryId) => ({
		tool: "codemode",
		input: { code: `return await tools.souliane__factory__factory__status(${JSON.stringify({ factory })})` },
	});

	/** A factory in which #7 is stuck. */
	async function stuck(): Promise<FactoryId> {
		const factory = await world.factory(["Done."]);
		world.says({ answer: { ...nothing, items: [issue({ state: "stuck", note: "Two sessions brought nothing." })] } });
		await world.ran(factory, "code");
		return factory;
	}

	it("the tool tells an ordinary session what is stuck", async () => {
		const factory = await stuck();
		const session = await world.session(await world.model([statusOf(factory), "One thing."]));
		await world.say(session, "What is stuck?");

		const entries = await world.transcript(session, "the answer", (now) => resultsOf(now).length === 1);
		assert.match(
			resultsOf(entries)[0]!,
			/\[acme\/shop #7\]\(https:\/\/github\.com\/acme\/shop\/issues\/7\) Add a gift card/,
		);
		assert.match(resultsOf(entries)[0]!, /Two sessions brought nothing/);
	});

	it("a mention in a message brings the same text", async () => {
		const factory = await stuck();
		const session = await world.session(await world.model(["One thing."]));
		const mention = mentionPart(thingMentionType(FactoryKind), { workspace: world.pi, thing: factory }, "Factory");
		await world.say(session, "What is stuck in ", mention);

		const entries = await world.transcript(
			session,
			"the message",
			(now) => now.length > 0 && textOf(now.at(-1)) !== "",
		);
		// A page is told only how long the text is that the agent reads.
		const { text } = await world.with(factory, (held, ctx) => held.status!({}, ctx));
		assert.match(text, /acme\/shop #7[\s\S]*Two sessions brought nothing/);
		assert.match(JSON.stringify(entries), new RegExp(`"outcome":"expanded".*"chars":${text.length}\\b`));
	});

	it("a session of the factory itself is refused", async () => {
		const factory = await world.factory([]);
		const model = await world.model([statusOf(factory), "Done."]);
		await world.with(factory, (held, ctx) => held.changeSettings!({ model }, ctx));
		const actions = [start(issue(), { folder: world.clones })];
		world.says({ answer: { ...nothing, items: [issue()], actions } }, { answer: { ...nothing, items: [issue()] } });
		await world.with(factory, (held, ctx) => held.runNow!({ loop: "code" }, ctx));

		const [line] = await world.board(factory, "the session", ([row]) => row !== undefined && row.building !== null);
		const entries = await world.transcript(line!.building!, "the refusal", (now) => resultsOf(now).length === 1);
		assert.match(resultsOf(entries)[0]!, /closed to this session/);
	});
});
