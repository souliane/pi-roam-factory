// What another plugin does for a loop it made: it gives its runs material, says that one has nothing to do, and adds it.
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
	BACKGROUND_CONTEXT as context,
	Request,
	ThingsList,
	type TypedPath,
	until,
	uuidv7,
} from "@earendil-works/pi-roam/v1";
import { within } from "@earendil-works/pi-roam/v1/testing";
import { smallPlugin } from "../../shared/test/small-plugin.ts";
import { type LoopFeed, LoopsAnywhere } from "../contract.server.ts";
import { type LoopId, type LoopsId, LoopsKind } from "../contract.ts";
import { DAILY, handIn, textOf, World } from "./kit.ts";

const SERVER = `
import { defineFacet, plugin } from "@earendil-works/pi-roam/v1";

const Feeds = plugin("souliane.loops").registry("feeds", { version: 1 });

export default defineFacet((_host, self) => {
	self.contribute(Feeds, { read: async (asked) => globalThis.playedFeed(asked) });
});
`;

type Asked = Parameters<LoopFeed["read"]>[0];

let world: World;
/** What the feed was asked, and what it gives from now on. */
let asked: Asked[];
let gives: string | null | undefined;
beforeEach(async () => {
	asked = [];
	(globalThis as { playedFeed?: (each: Asked) => unknown }).playedFeed = (each) => {
		asked.push(each);
		return gives;
	};
	world = await World.open((root) => [smallPlugin(root, "test.played-feed", "Gives a loop material", SERVER)]);
});
afterEach(async () => {
	assert.deepEqual(world?.server.errors, []);
	await world?.close();
});

const RESULT = handIn({ title: "T", text: "Yesterday's finding." });
const HEADING = "## Material for this run, no order";

/** The first message of `session`. */
async function told(session: string): Promise<string> {
	const entries = await world.transcript(session as never, "its first message", (now) => now.length > 0);
	return textOf(entries[0]);
}

describe("a run of a loop with a feed", () => {
	it("is told its material, fenced, after being asked with the time of the last run", async () => {
		gives = "Two pieces stood still.\n```\nand a fence of its own";
		const at = await world.loop([RESULT, "Done."]);
		const first = await world.ran(at);
		const brief = await told(first.session!);
		assert.ok(brief.includes(`${HEADING}\n\n\`\`\`\`\n${gives}\n\`\`\`\``), brief);
		const second = await world.ran(at);
		assert.ok((await told(second.session!)).includes("Yesterday's finding."));
		assert.deepEqual(asked, [
			{ loop: at.loop, workspace: world.pi, since: 0 },
			{ loop: at.loop, workspace: world.pi, since: first.lastRunAt },
		]);
	});

	it("with nothing to do is none: no session, the results stay, only its time is noted", async () => {
		gives = "Something.";
		const at = await world.loop([RESULT, "Done."]);
		const before = await world.ran(at);
		gives = null;
		const after = await world.ran(at);
		assert.deepEqual([after.results, after.session, after.failure], [before.results, before.session, null]);
		assert.ok(after.lastRunAt! > before.lastRunAt!);
		assert.equal(await world.sessions(), 1);
		await world.cards(1);
	});

	it("of a loop that isn't the feed's begins as without one", async () => {
		gives = undefined;
		const at = await world.loop([RESULT, "Done."]);
		const brief = await told((await world.ran(at)).session!);
		assert.ok(brief.includes("This is the first run"), brief);
		assert.ok(!brief.includes(HEADING));
	});

	it("isn't asked about the work on an answer", async () => {
		gives = "Something.";
		const at = await world.loop([RESULT, "Done.", "More."]);
		await world.ran(at);
		const [card] = await world.cards(1);
		await world.as(async (ctx) =>
			(await ctx.get(Request, { request: card!.request })).answer!({ answer: { words: "Go on." } }, ctx),
		);
		await world.cards(1);
		assert.equal(asked.length, 1);
	});
});

/** Adds the loop `loop` for the server, in Pi. */
function add(loop: LoopId, name: string): Promise<boolean> {
	return world.server.host.root(async (ctx) => {
		const make = {
			name,
			when: { ...DAILY, days: [...DAILY.days] },
			instruction: "Look.",
			location: { machine: world.machine, folder: world.root as TypedPath },
			on: true,
		};
		const anywhere = await ctx.get(LoopsAnywhere, {});
		return anywhere.add({ workspace: world.pi, person: world.owner.person, loop, make }, ctx);
	}, context);
}

/** The lists right in Pi, each with the names of its loops and whether they are on. */
function lists(): Promise<(readonly [string, boolean])[][]> {
	return world.as(async (ctx) => {
		const { list } = await ctx.get(ThingsList, { workspace: world.pi, kind: LoopsKind.name, from: "here" });
		const { rows } = await until(list, () => true, ctx);
		return Promise.all(
			rows.map(async (row) => {
				const thing = row.thing as LoopsId;
				const held = await ctx.get(LoopsKind.contract, { workspace: world.pi, thing });
				const loops = await until(held.loops!, () => true, within("its loops", ctx));
				return loops.map(({ name, on }) => [name, on] as const);
			}),
		);
	});
}

/** Takes the loop `loop` away for the server. */
function remove(loop: LoopId): Promise<unknown> {
	return world.server.host.root(async (ctx) => (await ctx.get(LoopsAnywhere, {})).remove({ loop }, ctx), context);
}

describe("a loop another plugin adds", () => {
	it("comes into a list made for it, once for each id, and the next one into the same list", async () => {
		const first = uuidv7() as LoopId;
		assert.equal(await add(first, "Look back"), false, "there is no model yet");
		assert.deepEqual(await lists(), []);
		await world.model([]);
		assert.equal(await add(first, "Look back"), true);
		assert.equal(await add(first, "Once more"), true);
		assert.deepEqual(await lists(), [[["Look back", true]]]);
		await add(uuidv7() as LoopId, "Another");
		assert.deepEqual(await lists(), [
			[
				["Look back", true],
				["Another", true],
			],
		]);
		await remove(first);
		await remove(first);
		assert.deepEqual(await lists(), [[["Another", true]]]);
	});
});
