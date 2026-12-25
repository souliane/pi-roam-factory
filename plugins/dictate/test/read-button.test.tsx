// The reading button beside the microphone, on the real composer with the plugin's own page facet, in a session whose
// agent the test writes for: its states, what is read and what never is, and what silences it.
import "../../shared/test/red-page.ts";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { allow, constant, BACKGROUND_CONTEXT as context, type JsonValue } from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { AgentConversation } from "@earendil-works/pi-roam/v1/sessions";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import {
	insertText,
	type PageStandIns,
	pageStandIns,
	type StandIn,
	type StandInValue,
	standInValue,
} from "@earendil-works/pi-roam/v1/testing/page";
import { Composer } from "@earendil-works/pi-roam/v1/web/transcript";
import { fireEvent, waitFor } from "@testing-library/dom";
import { useState } from "react";
import { ReadAloud, ShowReading } from "../preferences.ts";
import { pageVoice } from "../voice.ts";
import dictatePage from "../web.tsx";
import { Socket } from "./fake-socket.ts";
import { Audio, installFakes, removeFakes } from "./fakes.ts";
import { serviceStandIn } from "./service-stand-in.ts";
import { type Answer, answer, person, view } from "./views.ts";

const pi = ids.workspace("pi");
const MAIN = "1" as ConversationKey;
const SUBAGENT = "7" as ConversationKey;
const talk = ids.session("talk");
const other = ids.session("other");
const OLD = [person(1), answer(2, 20, "An old answer. Nobody reads it.")];

let page: PageStandIns | undefined;

afterEach(async () => {
	await page?.close(context);
	page = undefined;
	// The page's voice is the module's: the next case starts before any press.
	pageVoice.close();
	removeFakes();
});

/**
 * A session's agent on its worker: `says` writes the main conversation's next view. What it says before the page has
 * `followed` is in the first view, and so counts as old.
 */
function agentOf(session: typeof talk): {
	standIn: StandIn;
	says: (entries: readonly Answer[], written?: Answer) => void;
	followed: () => Promise<void>;
} {
	let isFollowed = false;
	const views: StandInValue<JsonValue> = standInValue<JsonValue>(json(view(OLD)));
	const refused = async (): Promise<never> => assert.fail("the page only reads the conversation");
	return {
		says: (entries, written) => views.set(json(view(entries, written))),
		followed: async () => {
			await waitFor(() => assert.ok(isFollowed, "the page follows the conversation"));
			await settled();
		},
		standIn: {
			session,
			serve: (host) =>
				host.serve(
					AgentConversation,
					(_params, _principal, _admitted, self) => ({
						view: () => {
							isFollowed = true;
							return views.watch(self);
						},
						returned: () => constant([]),
						entries: refused,
						image: refused,
						submit: refused,
						withdraw: refused,
						take: refused,
						abort: refused,
						compact: refused,
						cancelCompaction: refused,
					}),
					{ admit: () => constant(allow({ granted: ["read", "send"] })) },
				),
		},
	};
}

/** A view as it comes over the wire. */
const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as JsonValue;

type Options = { readonly on?: boolean; readonly shown?: boolean; readonly conversation?: ConversationKey };

/** A page with the composer of the session `talk` (or, by `go`, of `other`, or none), recording what it sends. */
async function open({ on = false, shown = true, conversation = MAIN }: Options = {}) {
	const service = serviceStandIn();
	const [agent, second] = [agentOf(talk), agentOf(other)];
	const session = (workspace: typeof talk, name: string) => ({
		workspace,
		kind: ids.kind("pi.sessions.session"),
		name,
	});
	const p = await pageStandIns(
		{
			tree: {
				workspace: pi,
				kind: ids.kind("pi.things.pi"),
				name: "Root",
				children: [session(talk, "Talk"), session(other, "Other")],
			},
			serve: [service.standIn, agent.standIn, second.standIn],
			builtIns: ["things", "transcript", "preferences"],
			facets: [{ name: "souliane.dictate", facet: dictatePage }],
			preferences: [
				[ReadAloud, on],
				[ShowReading, shown],
			],
		},
		context,
	);
	page = p;
	installFakes();
	const sent: string[] = [];
	let go: (to: typeof talk | undefined) => void = () => {};
	function Page() {
		const [at, setAt] = useState<typeof talk | undefined>(talk);
		go = setAt;
		return (
			<Composer
				draft={at ?? "start"}
				key={at ?? "start"}
				send={async (parts) => {
					sent.push(parts.join(""));
				}}
				slots={["controls"]}
				where={at === undefined ? { workspace: pi } : { workspace: at, session: at, conversation }}
			/>
		);
	}
	p.render(<Page />);
	const find = <E extends HTMLElement>(selector: string) =>
		waitFor(() => {
			const element = document.querySelector<E>(selector);
			assert.ok(element !== null, selector);
			return element;
		});
	const button = () => document.querySelector<HTMLButtonElement>("[data-read]");
	const state = (expected: string) => waitFor(() => assert.equal(button()?.dataset.read, expected));
	const dictate = await find<HTMLButtonElement>("[data-dictate]");
	await waitFor(() => assert.equal(dictate.disabled, false));
	return {
		p,
		service,
		agent,
		second,
		sent,
		find,
		button,
		state,
		/** Leaves for another composer, once its button is there. */
		go: async (to: typeof talk | undefined) => {
			const left = button();
			go(to);
			await waitFor(() => assert.ok(button() !== null && button() !== left));
		},
		alert: () => document.querySelector('[role="alert"]')?.textContent ?? undefined,
		tap: async () => p.user.click(button()!),
		/** Taps reading on and waits until the page follows the conversation. */
		turnOn: async () => {
			await p.user.click(button()!);
			await state("on");
			await agent.followed();
		},
		/** The socket the page reads over, once it is open and has asked `texts` in all; it says it is ready. */
		reads: async (...texts: string[]) => {
			const socket = await waitFor(() => {
				const found = Socket.opened.findLast(({ url }) => url.includes("/speak/"));
				assert.ok(found !== undefined, "a reading socket");
				return found;
			});
			if (socket.sent.length === 0) socket.says("ready");
			await waitFor(() =>
				assert.deepEqual(
					socket.asked.map(({ text }) => text),
					texts,
				),
			);
			return socket;
		},
	};
}

/** A moment for what a page does with a view, or should not do. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 100));

const readings = () => Socket.opened.filter(({ url }) => url.includes("/speak/"));

describe("the reading button", () => {
	it("is off until the first tap, which remembers the choice; another tap turns it off", async () => {
		const { p, agent, button, state, tap, reads } = await open();
		await state("off");
		assert.equal(button()!.getAttribute("aria-label"), "Read answers aloud");
		assert.equal(button()!.getAttribute("aria-pressed"), "false");
		agent.says([...OLD, answer(3, 30, "Not asked for.")]);
		await settled();
		assert.equal(readings().length, 0);

		await tap();
		await state("on");
		assert.equal(button()!.getAttribute("aria-label"), "Stop reading answers aloud");
		await agent.followed();
		agent.says([...OLD, answer(3, 30, "Not asked for.")], answer(0, 40, "New words. An"));
		const socket = await reads("New words.");
		await state("reading");
		assert.equal(button()!.getAttribute("aria-label"), "Reading aloud. Tap to stop.");
		socket.speaks("1");
		await waitFor(() => assert.equal(Audio.playing.length, 1));

		await tap();
		assert.equal(Audio.playing.length, 0, "silent with the tap itself");
		assert.equal(socket.cancels, 1);
		await state("off");
		const saved = p.log.calls.filter(({ method }) => method === "set").map(({ args }) => JSON.stringify(args));
		assert.equal(saved.length, 2);
		assert.match(saved[0]!, /true/);
		assert.match(saved[1]!, /false/);
	});

	it("stands beside the microphone, and is gone when the person hides it, with all reading", async () => {
		const { p, agent, button, state, turnOn, reads } = await open();
		await state("off");
		const buttons = [...document.querySelectorAll("[data-dictate], [data-read]")];
		assert.deepEqual(
			buttons.map((each) => (each as HTMLElement).dataset.dictate !== undefined),
			[true, false],
		);
		await turnOn();
		agent.says(OLD, answer(0, 30, "One. Tw"));
		(await reads("One.")).speaks("1");
		await waitFor(() => assert.equal(Audio.playing.length, 1));
		p.behavior.setPreference(ShowReading, false);
		await waitFor(() => assert.ok(button() === null));
		assert.equal(Audio.playing.length, 0);
		assert.ok(document.querySelector("[data-dictate]") !== null, "dictation stays");
	});

	it("is not in a subagent's composer", async () => {
		const { button } = await open({ conversation: SUBAGENT, on: true });
		await waitFor(() => assert.ok(button() === null));
	});

	it("turns on before there is a session, for the one that starts", async () => {
		const { go, second, tap, state, reads, button } = await open();
		await go(undefined);
		await state("off");
		await tap();
		await state("on");
		await go(other);
		await state("on");
		await second.followed();
		second.says([...OLD, answer(3, 30, "Hello.")]);
		await reads("Hello.");
		assert.equal(button()?.getAttribute("aria-pressed"), "true");
	});
});

describe("what is read", () => {
	it("is each new answer once, sentence by sentence, never an old one", async () => {
		const { agent, turnOn, reads, state } = await open();
		await state("off");
		await turnOn();
		agent.says([...OLD, person(3)], answer(0, 40, "First. Sec"));
		const socket = await reads("First.");
		agent.says([...OLD, person(3)], answer(0, 40, "First. Second. The `co"));
		await reads("First.", "Second.");
		const done = [...OLD, person(3), answer(4, 40, "First. Second. The `code` third.\n\n```\nnot. This\n```\n")];
		agent.says(done);
		await reads("First.", "Second.", "The code third.");
		agent.says([...done, person(5)]);
		await settled();
		assert.equal(socket.asked.length, 3);
		assert.equal(readings().length, 1);
	});

	it("is nothing when a conversation is opened, or opened again", async () => {
		const { agent, second, go, state, turnOn, reads } = await open();
		await state("off");
		await turnOn();
		agent.says([...OLD, answer(3, 30, "Heard.")]);
		const socket = await reads("Heard.");
		await go(other);
		await state("on");
		await second.followed();
		agent.says([...OLD, answer(3, 30, "Heard."), answer(4, 40, "Said while away.")]);
		await go(talk);
		await state("on");
		await agent.followed();
		assert.equal(readings().length, 1, "nothing asked for since");
		assert.equal(socket.asked.length, 1);
		second.says([...OLD, answer(3, 30, "Elsewhere.")]);
		await settled();
		assert.equal(readings().length, 1, "only the conversation shown");
		agent.says([...OLD, answer(3, 30, "Heard."), answer(4, 40, "Said while away."), answer(5, 50, "Back.")]);
		await waitFor(() => assert.equal(readings().length, 2));
		await reads("Back.");
	});

	it("waits, on a page where reading was on before, for a press in the message box", async () => {
		const { agent, state, tap, find, p, reads, button } = await open({ on: true });
		await state("waiting");
		assert.equal(button()!.getAttribute("aria-label"), "Reading aloud is on. Tap to hear it on this page.");
		agent.says([...OLD, answer(3, 30, "By surprise.")]);
		await settled();
		assert.equal(readings().length, 0);
		await p.user.click(await find("[data-message]"));
		await state("on");
		await agent.followed();
		agent.says([...OLD, answer(3, 30, "By surprise."), answer(4, 40, "Expected.")]);
		await reads("Expected.");
		await tap();
		await state("off");
	});

	it("starts with a tap on the button too while it waits, and stays on", async () => {
		const { state, tap, button } = await open({ on: true });
		await state("waiting");
		await tap();
		await state("on");
		assert.equal(button()?.getAttribute("aria-pressed"), "true");
	});

	it("is read on one page of the person's: the one used last", async () => {
		const { service, agent, state, turnOn, reads, tap } = await open();
		await state("off");
		await turnOn();
		agent.says(OLD, answer(0, 30, "One. Tw"));
		(await reads("One.")).speaks("1");
		await waitFor(() => assert.equal(Audio.playing.length, 1));
		service.reader.set("another page");
		await state("waiting");
		assert.equal(Audio.playing.length, 0);
		agent.says([...OLD, answer(3, 30, "One. Two.")]);
		await settled();
		assert.equal(readings().length, 1);
		await tap();
		await state("on");
		assert.notEqual(service.reader.value, "another page");
	});
});

describe("what silences it", () => {
	/** A page reading an answer that is still being written. */
	async function reading() {
		const opened = await open();
		await opened.state("off");
		await opened.turnOn();
		opened.agent.says(OLD, answer(0, 30, "One. Two. Th"));
		const socket = await opened.reads("One.", "Two.");
		socket.speaks("1");
		await waitFor(() => assert.equal(Audio.playing.length, 1));
		/** Silent, and the rest of the answer stays unread, but the next one is read. */
		const silenced = async () => {
			assert.equal(Audio.playing.length, 0);
			assert.equal(socket.cancels, 1);
			await opened.state("on");
			opened.agent.says([...OLD, answer(3, 30, "One. Two. Three. Four.")]);
			await settled();
			assert.equal(socket.asked.length, 2);
			opened.agent.says([...OLD, answer(3, 30, "One. Two. Three. Four."), answer(4, 40, "Next.")]);
			await opened.reads("One.", "Two.", "Next.");
		};
		return { ...opened, socket, silenced };
	}

	it("dictating: at once, for as long as it lasts, and it never sends", async () => {
		const { p, agent, find, state, sent, socket, tap } = await reading();
		const dictate = await find<HTMLButtonElement>("[data-dictate]");
		await p.user.click(dictate);
		assert.equal(Audio.playing.length, 0, "before the microphone hears anything");
		assert.equal(socket.cancels, 1);
		const microphone = await waitFor(() => {
			const found = Socket.opened.find(({ url }) => url.includes("/listen"));
			assert.ok(found !== undefined);
			return found;
		});
		microphone.says("ready");
		await waitFor(() => assert.equal(dictate.dataset.dictate, "listening"));
		await state("on");
		agent.says([...OLD, answer(3, 30, "One. Two. Three."), answer(4, 40, "Meanwhile.")]);
		microphone.hears("some words");
		await settled();
		assert.equal(socket.asked.length, 2, "nothing is read meanwhile");
		await p.user.click(dictate);
		await waitFor(() => assert.ok(microphone.finished));
		microphone.says("vad");
		await waitFor(() => assert.equal(dictate.dataset.dictate, "idle"));
		agent.says([...OLD, answer(3, 30, "One."), answer(4, 40, "Meanwhile."), answer(5, 50, "After.")]);
		await waitFor(() => assert.equal(socket.asked.at(-1)?.text, "After."));
		assert.deepEqual(sent, [], "neither of the two sends");
		assert.match((await find("[data-message]")).textContent ?? "", /some words/);
		await tap();
		await state("off");
		assert.deepEqual(sent, []);
	});

	it("sending by Enter", async () => {
		const { p, find, sent, silenced } = await reading();
		const field = await find("[data-message]");
		await p.user.click(field);
		await p.user.keyboard("{Enter}");
		assert.equal(Audio.playing.length, 1, "with nothing written Enter sends nothing");
		insertText(field, "Go on.");
		await p.user.keyboard("{Enter}");
		await silenced();
		assert.deepEqual(sent, ["Go on."]);
	});

	it("sending by Send", async () => {
		const { p, find, sent, silenced } = await reading();
		const field = await find("[data-message]");
		await p.user.click(field);
		insertText(field, "Go on.");
		await p.user.click(await find("[data-composer-send]"));
		await silenced();
		assert.deepEqual(sent, ["Go on."]);
	});

	it("sending from Send's menu", async () => {
		const { p, find, sent, silenced } = await reading();
		const field = await find("[data-message]");
		await p.user.click(field);
		insertText(field, "Go on.");
		fireEvent.contextMenu(await find("[data-composer-send]"));
		await p.user.click(await find('[data-composer-send-as="followUp"]'));
		await silenced();
		assert.deepEqual(sent, ["Go on."]);
	});

	it("leaving the conversation", async () => {
		const { go, socket } = await reading();
		await go(other);
		await waitFor(() => assert.equal(Audio.playing.length, 0));
		assert.equal(socket.readyState, 3);
	});
});

describe("without the speech server", () => {
	it("says so when it is turned on, and dictation and writing go on", async () => {
		const { p, service, state, tap, alert, find, sent, button } = await open();
		service.reachable = false;
		await state("off");
		await tap();
		await waitFor(() => assert.equal(alert(), "Not read aloud: the speech server isn't reachable."));
		assert.equal(button()!.disabled, false);
		assert.equal((await find<HTMLButtonElement>("[data-dictate]")).disabled, false);
		const field = await find("[data-message]");
		await p.user.click(field);
		insertText(field, "Still here.");
		await p.user.keyboard("{Enter}");
		await waitFor(() => assert.deepEqual(sent, ["Still here."]));
		await tap();
		await state("off");
		assert.equal(alert(), undefined);
	});

	it("says so when it goes while it reads, and tries again with the next answer", async () => {
		const { agent, state, turnOn, reads, alert } = await open();
		await state("off");
		await turnOn();
		agent.says(OLD, answer(0, 30, "One. Tw"));
		(await reads("One.")).onclose?.();
		await waitFor(() => assert.equal(alert(), "Not read aloud: the speech server isn't reachable."));
		await state("on");
		agent.says([...OLD, answer(3, 30, "One. Two."), answer(4, 40, "Next.")]);
		await waitFor(() => assert.equal(readings().length, 2));
		(await reads("Next.")).speaks("2");
		await waitFor(() => assert.equal(alert(), undefined));
	});
});
