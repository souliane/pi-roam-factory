// The look before building, on a real server: a session of the coding loop that hands in what it found, and the card on
// which a person answers its doubts, with a choice or in their own words.
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { MachineConnections } from "@earendil-works/pi-roam/v1/server/environments";
import { removeSession } from "../../shared/session-end.ts";
import { ask, issue, nothing, resultsOf, start, textOf, World } from "./kit.ts";

let world: World;
beforeEach(async () => {
	world = await World.open();
});
afterEach(async () => {
	assert.deepEqual(world?.server.errors, []);
	await world?.close();
});

const wish = issue({ state: "checking", branch: null, note: "An agent looks whether it still makes sense." });
const groundwork = {
	verdict: "differently",
	why: "The shop has vouchers already.",
	instead: "Extend the vouchers.",
	context: [{ from: "src/voucher.py", what: "Vouchers are made here.", url: null }],
	couldNotRead: [],
	decision: null,
} as const;

describe("the look before building", () => {
	it("is a session of the coding loop that reports what it found, once it is complete", async () => {
		const context = groundwork.context.map((each) => ({ ...each }));
		const report = { verdict: "differently", why: groundwork.why, context, could_not_read: [] };
		const tool = "souliane__factory__check__report";
		const factory = await world.factory([
			{ tool, input: report },
			{ tool, input: { ...report, instead: groundwork.instead } },
			"Done.",
		]);
		const begin = start(wish, { task: "check", title: "Check #7 Add a gift card", folder: world.clones });
		world.says(
			{ answer: { ...nothing, items: [wish], actions: [begin] } },
			{ answer: { ...nothing, items: [wish] } },
		);
		await world.only(factory, "code");

		const [run] = (await world.told(1)) as { task: string; ended: string; report: unknown }[];
		assert.deepEqual(run, {
			key: wish.key,
			task: "check",
			head: null,
			ended: "finished",
			report: { ...report, instead: groundwork.instead },
		});
		const [line] = await world.board(factory, "its session", ([row]) => row !== undefined && row.building !== null);
		const entries = await world.transcript(line!.building!, "both reports", (now) => resultsOf(now).length === 2);
		assert.match(resultsOf(entries)[0]!, /`instead` has to name the other way/);
		assert.match(entries.map(textOf).join("\n"), /# Look before anyone builds/);
	});

	it("is off until somebody switches it on, and left out for a ticket that says so", async () => {
		const factory = await world.factory([]);
		const ticket = { title: "Bump Python", text: "Everywhere.", repositories: "all" } as const;
		await world.with(factory, async (held, ctx) => {
			await held.createTicket!({ ...ticket, asItIs: true }, ctx);
			await held.createTicket!({ ...ticket, title: "Bump Node" }, ctx);
		});
		world.says({ answer: nothing });
		await world.ran(factory, "code");
		const { settings, tickets } = world.asked().at(-1)!.input;
		assert.equal(settings.check, false);
		assert.deepEqual(
			new Map(tickets.map(({ title, asItIs }) => [title, asItIs])),
			new Map([
				["Bump Python", true],
				["Bump Node", undefined],
			]),
		);

		await world.with(factory, (held, ctx) => held.changeSettings!({ check: true }, ctx));
		world.says({ answer: nothing });
		await world.ran(factory, "code");
		assert.equal(world.asked().at(-1)!.input.settings.check, true);
	});

	it("whose session somebody deletes while it works has failed, and the loop it belongs to says so", async () => {
		const factory = await world.factory([{ tool: "bash", input: { command: "sleep 8" } }, "Done."]);
		const begin = start(wish, { task: "check", title: "Check #7 Add a gift card", folder: world.clones });
		world.says(
			{ answer: { ...nothing, items: [wish], actions: [begin] } },
			{ answer: { ...nothing, items: [wish] } },
		);
		await world.only(factory, "code");
		const [line] = await world.board(factory, "its session", ([row]) => row !== undefined && row.building !== null);
		const keep = (await world.server.host.registry(MachineConnections, context)).value;
		const its = { person: world.owner.person, workspace: world.pi, machine: world.machine };
		await removeSession(world.server.host, keep, { session: line!.building!, ...its }, context);

		const { failure } = await world.run(factory, "code", "why it failed", (run) => run.failure !== null);
		assert.match(failure!.text, /^A session could not be run: /);
		const [run] = (await world.told(1)) as { task: string; ended: string; report: unknown }[];
		assert.deepEqual([run!.task, run!.ended, run!.report], ["check", "failed", null]);
	});

	it("that has doubts asks on a card, which takes the person's own words", async () => {
		const doubt = { ...wish, state: "asked-to-build", groundwork } as const;
		const choices = ["Do it as proposed", "Do it as written", "Leave it"];
		const asking = { ...nothing, items: [doubt], actions: [ask(doubt, { card: "check", choices })] };
		const factory = await world.factory([]);
		world.says({ answer: asking }, { answer: { ...nothing, items: [{ ...doubt, state: "building" }] } });
		await world.only(factory, "code");

		const [card] = await world.cards(1);
		await assert.rejects(world.settle(card!.request, "  "));
		await world.settle(card!.request, "Only for vouchers over 50 euros.");

		const answer = { key: wish.key, card: "check", answer: "Only for vouchers over 50 euros." };
		assert.deepEqual(await world.picked(1), [answer]);
		const given = world.asked().at(-1)!.input.items[0]!;
		assert.deepEqual(given.groundwork, groundwork, "what it found comes back to the engine unchanged");
	});
});
