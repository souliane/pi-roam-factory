// The loops on a real server without any session: presets and switches, a failure that shows, two wishes at once, and the
// checks of a repository's setup.
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { type TypedPath, until, Workspace } from "@earendil-works/pi-roam/v1";
import { within } from "@earendil-works/pi-roam/v1/testing";
import { comes } from "../../shared/test/comes.ts";
import { codeOf } from "../code.ts";
import { asShipped } from "../code-apply.ts";
import { type FactoryId, FactoryKind, type Repository } from "../contract.ts";
import { Trouble } from "../engine/trouble.ts";
import { NO_PLACE } from "../texts.ts";
import { issue, nothing, SHOP, World } from "./kit.ts";

let world: World;
beforeEach(async () => {
	world = await World.open();
});
afterEach(async () => {
	assert.deepEqual(world?.server.errors, []);
	await world?.close();
});

describe("a new factory", () => {
	it("is what is shipped, but for the model, which these tests choose", async () => {
		const factory = await world.factory([]);
		await world.with(factory, async (held, ctx) => {
			const [settings, steps, loops] = [
				await until(held.settings!, () => true, ctx),
				await until(held.steps!, () => true, ctx),
				await until(held.loops!, () => true, ctx),
			];
			const code = codeOf({ settings, steps, loops, ownLoops: [], repositories: [], skillSets: [] });
			assert.deepEqual(code, asShipped(code));
			assert.equal(settings.merge, "ask");
			assert.equal(loops.length, 3);
		});
	});
});

describe("the loops", () => {
	it("follow the preset, and a new factory runs none", async () => {
		const factory = await world.factory([]);
		const seen = () =>
			world.with(factory, async (held, ctx) => ({
				preset: await until(held.preset!, () => true, ctx),
				on: (await until(held.loops!, () => true, ctx)).filter(({ on }) => on).map(({ loop }) => loop),
				next: (await until(held.runs!, () => true, ctx)).filter(({ nextRunAt }) => nextRunAt !== null).length,
			}));
		assert.deepEqual(await seen(), { preset: "off", on: [], next: 0 });
		await world.with(factory, (held, ctx) => held.choosePreset!({ preset: "working" }, ctx));
		assert.deepEqual(await seen(), { preset: "working", on: ["code", "review", "ship"], next: 3 });
		await world.with(factory, (held, ctx) => held.switchLoop!({ loop: "ship", on: false }, ctx));
		assert.deepEqual(await seen(), { preset: null, on: ["code", "review"], next: 2 });
		await world.with(factory, (held, ctx) => held.choosePreset!({ preset: "reviews" }, ctx));
		assert.deepEqual(await seen(), { preset: "reviews", on: ["review"], next: 1 });
		await world.with(factory, (held, ctx) => held.choosePreset!({ preset: "off" }, ctx));
		assert.deepEqual(await seen(), { preset: "off", on: [], next: 0 });
		await assert.rejects(
			world.with(factory, (held, ctx) => held.choosePreset!({ preset: "party" }, ctx)),
			/no such preset/,
		);
	});

	it("show a failure in words, keep the board, and forget the failure after a good run", async () => {
		const factory = await world.factory([]);
		world.says(
			{ answer: { ...nothing, items: [issue({ state: "proposed" })], log: ["Found #7."] } },
			{ trouble: { text: "GitHub did not answer.", retry: true } },
			{ fault: "head is undefined" },
			{ trouble: { text: "Sign in with gh auth login.", retry: false } },
			{ answer: { ...nothing, items: [issue({ state: "proposed" })] } },
		);
		await world.only(factory, "code");
		const good = await world.run(factory, "code", "the first run", ({ lastRunAt }) => lastRunAt !== null);
		assert.deepEqual([good.did, good.failure], [["Found #7."], null]);
		const minutes = ({ nextRunAt, lastRunAt }: typeof good) => Math.round((nextRunAt! - lastRunAt!) / 60_000);
		assert.equal(minutes(good), 15);
		const first = await world.ran(factory, "code");
		assert.deepEqual(
			[first.failure!.text, first.failure!.retry, minutes(first)],
			["GitHub did not answer.", true, 1],
		);
		assert.deepEqual(first.did, ["Found #7."], "what the last good run did stays");
		const second = await world.ran(factory, "code");
		assert.equal(second.failure!.text, "head is undefined");
		assert.equal(minutes(second), 2);
		const third = await world.ran(factory, "code");
		assert.deepEqual(
			[third.failure!.text, third.failure!.retry, minutes(third)],
			["Sign in with gh auth login.", false, 5],
		);
		assert.equal((await world.board(factory, "the board", () => true)).length, 1);
		assert.deepEqual((await world.ran(factory, "code")).failure, null);
	});

	it("run once at a time in a repository, and once more for a wish made meanwhile, across a restart", async () => {
		const factory = await world.factory([]);
		world.says({ waitFor: "go" });
		const wish = (loop: string) => world.with(factory, (held, ctx) => held.runNow!({ loop }, ctx));
		await wish("code");
		await world.run(factory, "code", "its start", ({ running }) => running);
		await Promise.all([wish("code"), wish("code"), wish("review")]);
		await world.restart();
		await world.run(factory, "code", "its start again", ({ running }) => running);
		world.engine.allow("go");
		await world.run(factory, "review", "the review loop", ({ lastRunAt }) => lastRunAt !== null);
		await world.run(factory, "code", "the end", ({ running, lastRunAt }) => !running && lastRunAt !== null);
		let under = 0;
		const calls = world.asked().filter(({ turn }) => turn > 1);
		for (const { at } of calls) {
			under += at === "start" ? 1 : -1;
			assert.ok(under <= 1, "two at once");
		}
	});
});

describe("the instruction of a loop", () => {
	it("is somebody's own once they wrote one, and the shipped one again when they take it back", async () => {
		const factory = await world.factory([]);
		const write = (instruction: string | null) =>
			world.with(factory, (held, ctx) => held.changeLoop!({ loop: "review", instruction }, ctx));
		const told = (isShipped: boolean) =>
			world.with(factory, async (held, ctx) => {
				const loops = await until(
					held.loops!,
					(all) => all.some(({ loop, shipped }) => loop === "review" && shipped === isShipped),
					within("its instruction", ctx),
				);
				return loops.find(({ loop }) => loop === "review")!.instruction;
			});
		const shipped = await told(true);
		await write("Review the change. Be kind.");
		assert.equal(await told(false), "Review the change. Be kind.");
		await write(null);
		assert.equal(await told(true), shipped);
	});
});

describe("a ticket written while the coding loop looks", () => {
	it("stays on the Board, and the next look comes at once", async () => {
		const factory = await world.factory([]);
		world.says({ waitFor: "go", answer: nothing }, { answer: nothing });
		await world.only(factory, "code");
		await world.run(factory, "code", "its start", ({ running }) => running);
		const ticket = { title: "Python 3.14", text: "Raise it.", repositories: "all" } as const;
		await world.with(factory, (held, ctx) => held.createTicket!(ticket, ctx));
		world.engine.allow("go");

		await comes("two looks", () => world.asked().filter(({ at }) => at === "start").length >= 2);
		const { input } = world.asked().findLast(({ at }) => at === "start")!;
		assert.deepEqual(
			input.items.map(({ title, state }) => [title, state]),
			[["Python 3.14", "found"]],
		);
	});
});

describe("what isn't known yet", () => {
	it("keeps a ticket for the public repositories from being written: it could leave one out, or reach a private one", async () => {
		world.engine.checkWaitsFor = "the answer";
		world.engine.isPublic = true;
		const factory = await world.factory([]);
		const write = () =>
			world.with(factory, (held, ctx) =>
				held.createTicket!({ title: "Python 3.14", text: "Raise it.", repositories: "public" }, ctx),
			);
		await assert.rejects(write(), /It isn't known yet which repositories are public/);
		world.engine.allow("the answer");
		await world.with(factory, (held, ctx) =>
			until(held.repositories!, ([row]) => row?.public === true, within("what the check saw", ctx)),
		);
		assert.deepEqual((await write()).repositories, [SHOP]);
	});

	it("keeps a repository with a folder of its own off the list: no machine is chosen that could have it", async () => {
		const factory = await world.as(async (ctx) => {
			const pi = await ctx.get(Workspace, { workspace: world.pi });
			await until(pi.state, () => pi.makeThing !== undefined, within("Make in Pi", ctx));
			return (await pi.makeThing!({ kind: FactoryKind.name, name: "Factory", input: {} }, ctx)).thing as FactoryId;
		});
		await world.with(factory, async (held, ctx) => {
			const folder = world.clones as TypedPath;
			await assert.rejects(held.addRepository!({ repository: SHOP, folder }, ctx), new RegExp(NO_PLACE));
			assert.deepEqual(await until(held.repositories!, () => true, ctx), []);
		});
	});
});

describe("a repository's setup", () => {
	it("is checked once more when a setting changed while it was checked", async () => {
		world.engine.checkWaitsFor = "the change";
		const factory = await world.factory([]);
		await comes("a check", () => world.engine.checked.length > 0);
		await world.with(factory, (held, ctx) => held.changeSettings!({ label: "robot" }, ctx));
		world.engine.allow("the change");

		await world.with(factory, (held, ctx) =>
			until(held.repositories!, ([row]) => row?.checking === false, within("the end of it", ctx)),
		);
		assert.deepEqual(
			world.engine.checked.map(({ settings }) => settings.label),
			["factory", "robot"],
		);
	});

	it("made with its factory is known to be private or public once it was checked, and its pictures follow that", async () => {
		const seen = (factory: FactoryId, isPublic: boolean) =>
			world.with(factory, async (held, ctx) => {
				const isKnown = ([row]: readonly Repository[]) => row?.checking === false && row.public === isPublic;
				const [row] = await until(held.repositories!, isKnown, within("what the check saw", ctx));
				return row!.picturesOnGitHub;
			});
		const factory = await world.factory([]);
		assert.equal(await seen(factory, false), true);
		world.engine.isPublic = true;
		await world.with(factory, (held, ctx) => held.checkRepository!({ repository: SHOP }, ctx));
		assert.equal(await seen(factory, true), false);
	});

	it("is checked when it is added and when the machine changes; a failure and warnings show", async () => {
		const warning = { text: "main is not protected.", url: `https://github.com/${SHOP}/settings/branches` };
		world.engine.warnings = [warning];
		world.engine.isPublic = true;
		world.engine.machine = { text: "The agents work as you on this machine.", details: ["They can become root."] };
		world.engine.listed = {
			repositories: [{ repository: "Acme/Shop", url: "https://x", public: true, archived: false, fork: false }],
		};
		const factory = await world.factory([]);
		const checked = (what: string, failed: boolean) =>
			world.with(factory, async (held, ctx) => {
				const done = ([row]: readonly { checking: boolean; failure: unknown; public: boolean | null }[]) => {
					const hasFailed = row?.failure !== null;
					return row?.checking === false && hasFailed === failed && row.public !== null;
				};
				return (await until(held.repositories!, done, within(what, ctx)))[0]!;
			});
		const first = await checked("the first check", false);
		assert.deepEqual([first.repository, first.public, first.warnings], [SHOP, true, [warning]]);
		assert.deepEqual(first.machine, world.engine.machine);
		assert.equal(world.engine.checked[0]!.folder, `${world.clones}/shop`);
		world.engine.warnings = new Trouble("gh is not signed in.");
		await world.with(factory, (held, ctx) => held.checkRepository!({ repository: SHOP }, ctx));
		const second = await checked("the second check", true);
		assert.deepEqual([second.failure!.text, second.failure!.retry], ["gh is not signed in.", false]);
		assert.deepEqual(second.warnings, [warning], "the last known warnings stay");
		world.engine.warnings = new Trouble("GitHub gave no answer.", { retry: true });
		await world.with(factory, (held, ctx) => held.checkRepository!({ repository: SHOP }, ctx));
		const answered = ([row]: readonly Repository[]) => row?.failure?.text === "GitHub gave no answer.";
		const [third] = await world.with(factory, (held, ctx) =>
			until(held.repositories!, answered, within("the third check", ctx)),
		);
		assert.equal(third!.failure!.retry, true, "it is looked at again soon");
		await assert.rejects(
			world.with(factory, (held, ctx) => held.addRepository!({ repository: "ACME/shop" }, ctx)),
			/on the list already/,
		);
	});
});
