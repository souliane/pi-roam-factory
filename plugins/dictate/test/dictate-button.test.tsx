// The composer's button (page stand-ins), with a stand-in microphone, socket and service: a tap listens, what was said
// is written where the caret is, a second tap stops; what goes wrong is said beside the button.
import "../../shared/test/red-page.ts";
import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandIns, pageStandIns } from "@earendil-works/pi-roam/v1/testing/page";
import { waitFor } from "@testing-library/dom";
import { LISTEN_PATH } from "../contract.ts";
import { DictateButton } from "../dictate-button.tsx";
import { Socket } from "./fake-socket.ts";
import { installFakes, microphone, removeFakes } from "./fakes.ts";
import { serviceStandIn } from "./service-stand-in.ts";

const pi = ids.workspace("pi");

let page: PageStandIns | undefined;

afterEach(async () => {
	await page?.close(context);
	page = undefined;
	removeFakes();
});

async function open() {
	const p = await pageStandIns(
		{
			tree: { workspace: pi, kind: ids.kind("pi.things.pi"), name: "Root" },
			serve: [serviceStandIn().standIn],
			builtIns: ["things"],
		},
		context,
	);
	page = p;
	installFakes();
	const written: string[] = [];
	p.render(
		<DictateButton focus={() => {}} insert={(value) => written.push(String(value))} where={{ workspace: pi }} />,
	);
	const button = await p.screen.findByRole<HTMLButtonElement>("button", { name: "Dictate" });
	await waitFor(() => assert.equal(button.disabled, false));
	const phase = (expected: string) => waitFor(() => assert.equal(button.dataset.dictate, expected));
	/** Taps and waits for the socket, which says it is ready. */
	const listen = async () => {
		await p.user.click(button);
		const socket = await waitFor(() => {
			assert.equal(Socket.opened.length, 1);
			return Socket.opened[0]!;
		});
		socket.says("ready");
		await phase("listening");
		return socket;
	};
	return { p, button, written, phase, listen };
}

it("writes what was said at each pause and stops on a second tap", async () => {
	const { p, button, written, phase, listen } = await open();
	const socket = await listen();
	assert.ok(socket.url.endsWith(`${LISTEN_PATH}?token=one`) && socket.url.startsWith("ws"), socket.url);
	assert.equal(button.getAttribute("aria-label"), "Stop dictating");
	socket.says("speech_start");
	socket.says("speech_end");
	socket.says("final", " hello there ");
	assert.deepEqual(written, ["hello there "]);

	await p.user.click(button);
	await phase("finishing");
	// The fake microphone delivers nothing more: given up on after a moment.
	await waitFor(() => assert.ok(socket.finished));
	assert.equal(microphone.released, 1, "the microphone is let go");
	socket.says("speech_start");
	socket.says("speech_end");
	socket.says("vad");
	assert.equal(button.dataset.dictate, "finishing", "one utterance still has no text");
	socket.says("final", "and goodbye");
	await phase("idle");
	assert.deepEqual(written, ["hello there ", "and goodbye "]);
	assert.equal(socket.readyState, 3);
	assert.ok(p.screen.queryByRole("alert") === null);
});

it("says so when the connection is lost", async () => {
	const { p, phase, listen } = await open();
	const socket = await listen();
	socket.onclose?.();
	await phase("idle");
	assert.match((await p.screen.findByRole("alert")).textContent ?? "", /connection closed/);
	assert.equal(microphone.released, 1);
});

it("says so when the microphone is refused", async () => {
	microphone.refused = true;
	const { p, button, phase } = await open();
	await p.user.click(button);
	assert.match((await p.screen.findByRole("alert")).textContent ?? "", /Microphone not available/);
	await phase("idle");
	assert.equal(Socket.opened.length, 0);
});
