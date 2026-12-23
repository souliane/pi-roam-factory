// Sending while dictating, on the real composer with the plugin's own page facet: the last words are written first, then
// the message is sent once, as it was asked (Enter, Send, Send's menu); if they don't come, nothing is sent.
import "../../shared/test/red-page.ts";
import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context, type SessionId } from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { ids, PHONE, type Viewport } from "@earendil-works/pi-roam/v1/testing";
import { insertText, type PageStandIns, pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import { Composer } from "@earendil-works/pi-roam/v1/web/transcript";
import { fireEvent, waitFor } from "@testing-library/dom";
import dictatePage from "../web.tsx";
import { Socket } from "./fake-socket.ts";
import { installFakes, removeFakes } from "./fakes.ts";
import { serviceStandIn } from "./service-stand-in.ts";

const pi = ids.workspace("pi");
const session = ids.session("talk") as SessionId;
const IN_SESSION = { workspace: session, session, conversation: "1" as ConversationKey };

let page: PageStandIns | undefined;

afterEach(async () => {
	await page?.close(context);
	page = undefined;
	removeFakes();
});

type Sent = { readonly from: string; readonly text: string; readonly how: { whenBusy: string; to?: string } };

/** A page with one composer per name, each recording what it sends. */
async function open(names: readonly string[] = ["a"], options: { viewport?: Viewport; session?: boolean } = {}) {
	const p = await pageStandIns(
		{
			tree: { workspace: pi, kind: ids.kind("pi.things.pi"), name: "Root" },
			serve: [serviceStandIn().standIn],
			builtIns: ["things", "transcript"],
			facets: [{ name: "souliane.dictate", facet: dictatePage }],
			...(options.viewport === undefined ? {} : { viewport: options.viewport }),
		},
		context,
	);
	page = p;
	installFakes();
	const sent: Sent[] = [];
	p.render(
		<div>
			{names.map((name) => (
				<div data-testid={name} key={name}>
					<Composer
						draft={name}
						send={async (parts, how) => {
							sent.push({ from: name, text: parts.join(""), how });
						}}
						slots={["controls"]}
						where={options.session ? IN_SESSION : { workspace: pi }}
					/>
				</div>
			))}
		</div>,
	);
	const composer = async (name: string) => {
		const within = await p.screen.findByTestId(name);
		const found = <E extends HTMLElement>(selector: string) =>
			waitFor(() => {
				const element = within.querySelector<E>(selector);
				assert.ok(element !== null, selector);
				return element;
			});
		const field = await found("[data-message]");
		const dictate = await found<HTMLButtonElement>("[data-dictate]");
		await waitFor(() => assert.equal(dictate.disabled, false));
		const send = () => within.querySelector<HTMLButtonElement>("[data-composer-send]")!;
		const phase = (expected: string) => waitFor(() => assert.equal(dictate.dataset.dictate, expected));
		const alert = () => within.querySelector('[role="alert"]')?.textContent ?? undefined;
		const type = async (text: string) => {
			await p.user.click(field);
			insertText(field, text);
		};
		/** Starts dictating; answers the socket, which has said it is ready. */
		const listen = async () => {
			const before = Socket.opened.length;
			await p.user.click(dictate);
			const socket = await waitFor(() => {
				assert.equal(Socket.opened.length, before + 1);
				return Socket.opened[before]!;
			});
			socket.says("ready");
			await phase("listening");
			return socket;
		};
		return { field, dictate, send, phase, alert, type, listen };
	};
	return { p, sent, composer };
}

/** A moment for anything that should not happen. */
const moment = () => new Promise((resolve) => setTimeout(resolve, 150));

/** The server's end of a flush: what it still heard. */
async function lastWords(socket: Socket, text: string) {
	await waitFor(() => assert.ok(socket.finished));
	socket.says("speech_start");
	socket.says("speech_end");
	socket.says("vad");
	socket.says("final", text);
}

it("Enter writes the last words and then sends everything, once", async () => {
	const { p, sent, composer } = await open();
	const a = await composer("a");
	await a.type("Typed.");
	const socket = await a.listen();
	socket.hears("first words");
	await p.user.keyboard("{Enter}");
	await a.phase("finishing");
	await p.user.keyboard("{Enter}{Enter}");
	await p.user.click(a.send());
	await moment();
	assert.equal(sent.length, 0, "nothing goes before the last words");
	await lastWords(socket, "last words");
	await a.phase("idle");
	await waitFor(() => assert.equal(sent.length, 1));
	await moment();
	assert.deepEqual(
		sent.map(({ text }) => text.trim()),
		["Typed. first words last words"],
	);
	assert.equal(a.field.textContent, "");
	assert.equal(a.alert(), undefined);
});

it("Send tapped before anything is written yet sends the words once they are", async () => {
	const { sent, composer } = await open();
	const a = await composer("a");
	const socket = await a.listen();
	assert.ok(a.send().disabled, "the composer's Send is greyed while empty");
	fireEvent.pointerDown(a.send(), { button: 0, pointerId: 1 });
	fireEvent.pointerUp(a.send(), { button: 0, pointerId: 1 });
	await a.phase("finishing");
	await lastWords(socket, "only words");
	await waitFor(() => assert.equal(sent.length, 1));
	await moment();
	assert.deepEqual(
		sent.map(({ text }) => text.trim()),
		["only words"],
	);
});

it("Send tapped writes the last words first, on a phone too, where Enter only adds a line", async () => {
	const { p, sent, composer } = await open(["a"], { viewport: PHONE });
	const a = await composer("a");
	const socket = await a.listen();
	socket.hears("one");
	await p.user.click(a.field);
	await p.user.keyboard("{Enter}");
	await moment();
	assert.equal(sent.length, 0);
	assert.equal(a.dictate.dataset.dictate, "listening", "a line, no send");
	await p.user.click(a.send());
	await a.phase("finishing");
	assert.equal(sent.length, 0);
	await lastWords(socket, "two");
	await waitFor(() => assert.equal(sent.length, 1));
	await moment();
	assert.match(sent[0]!.text, /^one\s+two\s*$/);
});

it("keeps the queue key's and Send's menu's meaning", async () => {
	const { p, sent, composer } = await open(["a"], { session: true });
	const a = await composer("a");
	let socket = await a.listen();
	socket.hears("by key");
	await p.user.click(a.field);
	await p.user.keyboard("{Alt>}{Enter}{/Alt}");
	await lastWords(socket, "queued");
	await waitFor(() => assert.equal(sent.length, 1));

	socket = await a.listen();
	socket.hears("by menu");
	await waitFor(() => assert.equal(a.send().disabled, false));
	fireEvent.contextMenu(a.send());
	const item = await waitFor(() => {
		const found = document.querySelector<HTMLElement>('[data-composer-send-as="followUp"]');
		assert.ok(found !== null);
		return found;
	});
	await p.user.click(item);
	await a.phase("finishing");
	assert.equal(sent.length, 1);
	await lastWords(socket, "also queued");
	await waitFor(() => assert.equal(sent.length, 2));
	await moment();
	assert.deepEqual(
		sent.map(({ text, how }) => [text.trim().replace(/\s+/g, " "), how.whenBusy]),
		[
			["by key queued", "followUp"],
			["by menu also queued", "followUp"],
		],
	);
	await waitFor(() => assert.ok(document.querySelector("[data-composer-send-menu]") === null, "the menu closed"));
});

it("sends nothing and keeps the text when the last words don't arrive, and says so", async () => {
	const { p, sent, composer } = await open();
	const a = await composer("a");
	const socket = await a.listen();
	socket.hears("kept words");
	await p.user.click(a.field);
	await p.user.keyboard("{Enter}");
	await a.phase("finishing");
	socket.onclose?.();
	await a.phase("idle");
	await waitFor(() => assert.match(a.alert() ?? "", /^Not sent:/));
	await moment();
	assert.equal(sent.length, 0);
	assert.equal(a.field.textContent?.trim(), "kept words");

	// Not dictating any more: a send is the composer's own.
	await p.user.click(a.field);
	await p.user.keyboard("{Enter}");
	await waitFor(() => assert.equal(sent.length, 1));
	assert.equal(a.alert(), undefined);
});

it("a second tap on the dictate button gives the send up too", async () => {
	const { p, sent, composer } = await open();
	const a = await composer("a");
	const socket = await a.listen();
	socket.hears("kept words");
	await p.user.click(a.field);
	await p.user.keyboard("{Enter}");
	await a.phase("finishing");
	await p.user.click(a.dictate);
	await a.phase("idle");
	await waitFor(() => assert.match(a.alert() ?? "", /^Not sent:/));
	await moment();
	assert.equal(sent.length, 0);
	assert.equal(a.field.textContent?.trim(), "kept words");
});

it("leaves Shift+Enter alone, and Enter when not dictating", async () => {
	const { p, sent, composer } = await open();
	const a = await composer("a");
	await a.type("Typed only.");
	await p.user.keyboard("{Enter}");
	assert.equal(sent.length, 1, "sent at once");
	const socket = await a.listen();
	socket.hears("a line");
	await p.user.click(a.field);
	await p.user.keyboard("{Shift>}{Enter}{/Shift}");
	await moment();
	assert.equal(sent.length, 1);
	assert.equal(a.dictate.dataset.dictate, "listening");
	assert.ok(!socket.finished);
});

it("holds only the sends of the composer it is in", async () => {
	const { p, sent, composer } = await open(["a", "b"]);
	const a = await composer("a");
	const b = await composer("b");
	const socket = await a.listen();
	socket.hears("still dictating");
	await b.type("Other box.");
	await p.user.keyboard("{Enter}");
	assert.deepEqual(
		sent.map(({ from, text }) => [from, text]),
		[["b", "Other box."]],
	);
	await b.type("By its button.");
	await p.user.click(b.send());
	assert.equal(sent.length, 2);
	assert.equal(a.dictate.dataset.dictate, "listening");
	assert.ok(!socket.finished);
});
