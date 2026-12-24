// What an open page says while it is used: the rules on a page with a clock the test moves, and the page's own part over
// a stand-in server.
import "../../shared/test/red-page.ts";
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context, type PersonId } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns, type StandIn } from "@earendil-works/pi-roam/v1/testing/page";
import { waitFor } from "@testing-library/dom";
import { PageHere } from "../contract.ts";
import { watchUse } from "../here.tsx";
import web from "../web.tsx";

const touch = (type = "pointerdown") => document.body.dispatchEvent(new Event(type, { bubbles: true }));
const inFront = (state: "visible" | "hidden") =>
	Object.defineProperty(document, "visibilityState", { configurable: true, value: state });
const goTo = (path: string) => globalThis.history.pushState({}, "", path);
/** As a browser does when its page goes out of front or comes back. */
const turn = (state: "visible" | "hidden") => {
	inFront(state);
	document.dispatchEvent(new Event("visibilitychange"));
};

describe("a page", () => {
	/** What the page said, each time whether it showed the Inbox. */
	let said: boolean[] = [];
	let stop = (): void => undefined;
	/** A second at a time: a single tick would give every due look the last one's time. */
	const pass = (seconds: number) => {
		for (let passed = 0; passed < seconds; passed += 1) mock.timers.tick(1000);
	};

	beforeEach(() => {
		mock.timers.enable({ apis: ["setInterval", "Date"], now: 1_000_000 });
		said = [];
		stop = watchUse((inbox) => said.push(inbox));
	});
	afterEach(() => {
		stop();
		mock.timers.reset();
		inFront("visible");
		goTo("/");
	});

	it("says nothing until it is touched, then at once and once a minute", () => {
		pass(600);
		assert.deepEqual(said, []);
		touch();
		assert.equal(said.length, 1);
		touch();
		pass(59);
		touch();
		assert.equal(said.length, 1, "at most once a minute");
		pass(1);
		assert.equal(said.length, 2);
	});

	it("says nothing more once it wasn't touched for five minutes: open isn't enough", () => {
		touch();
		pass(299);
		assert.equal(said.length, 5);
		pass(3600);
		assert.equal(said.length, 5);
	});

	it("says nothing while it isn't in front", () => {
		inFront("hidden");
		touch();
		pass(60);
		assert.deepEqual(said, []);
		inFront("visible");
		pass(5);
		assert.equal(said.length, 1, "back in front, and touched within five minutes");
		inFront("hidden");
		pass(120);
		assert.equal(said.length, 1);
	});

	for (const type of ["pointerdown", "pointermove", "keydown", "wheel"])
		it(`counts a ${type} as a touch`, () => {
			touch(type);
			assert.equal(said.length, 1);
		});

	it("says at once each time the Inbox comes into view, also within a minute", () => {
		touch();
		goTo("/w/pi/-/~inbox");
		pass(5);
		assert.deepEqual(said, [false, true]);
		goTo("/w/pi/-/~inbox/a-request");
		touch();
		pass(30);
		assert.deepEqual(said, [false, true], "inside the Inbox: once a minute");
		goTo("/w/pi");
		pass(5);
		goTo("/w/pi/-/~inbox");
		pass(5);
		assert.deepEqual(said, [false, true, true, true]);
	});

	it("says once more that the Inbox went out of view: what came while it was open was seen", () => {
		goTo("/w/pi/-/~inbox");
		touch();
		pass(20);
		goTo("/w/pi");
		pass(5);
		assert.deepEqual(said, [true, true]);
		pass(60);
		assert.deepEqual(said, [true, true, false]);
	});

	it("says it at once as the page goes out of front with the Inbox open, and as it comes back", () => {
		goTo("/w/pi/-/~inbox");
		touch();
		pass(20);
		turn("hidden");
		assert.deepEqual(said, [true, true]);
		pass(120);
		assert.deepEqual(said, [true, true]);
		turn("visible");
		assert.deepEqual(said, [true, true, true]);
	});

	it("says nothing of an Inbox that goes out of view untouched: its person may be long gone", () => {
		goTo("/w/pi/-/~inbox");
		touch();
		// The machine slept: no look ran for an hour.
		mock.timers.setTime(Date.now() + 3_600_000);
		turn("hidden");
		assert.deepEqual(said, [true]);
	});

	it("is quiet after it was stopped", () => {
		goTo("/w/pi/-/~inbox");
		touch();
		stop();
		turn("hidden");
		touch();
		pass(600);
		assert.deepEqual(said, [true]);
	});
});

describe("each open page's own part", () => {
	let page: PageStandIns | undefined;
	afterEach(async () => {
		await page?.close(context);
		page = undefined;
	});

	async function open(answer: null | undefined) {
		const phone: StandIn = {
			serve: (host, calls) =>
				host.serve(
					PageHere,
					() => ({
						here: (args, ctx) => calls.answer({ contract: PageHere.name, method: "here", args } as never, ctx),
					}),
					{ admit: () => constant(allow({ person: "dana" as PersonId })) },
				),
		};
		page = await pageStandIns(
			{
				tree: { workspace: ids.workspace("pi"), kind: ids.kind("pi.things.pi"), name: "Root", role: "admin" },
				serve: [phone],
				answers: () => answer,
				builtIns: ["things", "preferences"],
				facets: [{ name: "souliane.phone", facet: web }],
			},
			context,
		);
		// Nothing of the plugin's but what it holds on every page.
		page.render(<main />);
		return page;
	}

	const calls = () => page!.log.calls.filter(({ contract }) => contract === PageHere.name).map(({ args }) => args);

	it("tells the server that its person is there, at a touch", async () => {
		const { user } = await open(null);
		// Once the page's part holds its remote, a touch is heard.
		await waitFor(async () => {
			await user.click(document.body);
			assert.deepEqual(calls(), [{ inbox: false }]);
		});
		await user.click(document.body);
		assert.equal(calls().length, 1);
	});

	it("says in the log when the server doesn't take it", async () => {
		const { user, errors } = await open(undefined);
		await waitFor(async () => {
			await user.click(document.body);
			assert.match(errors.map(String).join("\n"), /a page could not say that it is in use/);
		});
	});
});
