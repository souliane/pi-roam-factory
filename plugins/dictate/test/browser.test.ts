// Reading aloud in a real Chromium, on the session's own screen: the page may sound after the tap alone, an answer is
// read while the agent writes it, and sending silences it. Runs with PI_ROAM_BROWSER_TESTS=1 and CHROMIUM_BIN.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	BROWSER_SKIP,
	ids,
	type OpenedPage,
	openPage,
	owner,
	PHONE,
	TEST_MODEL_PROVIDER,
	testModelProvider,
} from "@earendil-works/pi-roam/v1/testing";
import { fakeSpeech, restoreEnv, setEnv } from "./server-kit.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

let page: OpenedPage;
let folder: string;
let speech: Awaited<ReturnType<typeof fakeSpeech>>;

before(async () => {
	if (BROWSER_SKIP) return;
	folder = await mkdtemp(join(tmpdir(), "reading-browser-"));
	speech = await fakeSpeech("token");
	await setEnv(folder, speech.env);
	page = await openPage({ plugins: [ROOT, TEST_MODEL_PROVIDER], as: owner, viewport: PHONE }, context);
});
after(async () => {
	restoreEnv();
	await page?.close(context);
	await speech?.close();
	if (folder !== undefined) await rm(folder, { recursive: true, force: true });
});

it("reads the answers of a session once its button was tapped", { skip: BROWSER_SKIP }, async () => {
	const { browser, server, as: boss } = page;
	const home = await server.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
	const script = ["An old answer.", "A **new** one. With `code`.", "Another."];
	const provider = await testModelProvider(server, { workspace: home, by: boss, script }, context);
	const session = await server.host.root(async (ctx) => {
		const by = { kind: "person", person: boss.person } as const;
		const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
		const spec = { workspace: home, name: "Talk", input: { model }, by };
		return (await makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, spec, ctx)).workspace;
	}, context);
	await page.open(`/w/${home}/${session}`);
	const send = async (text: string) => {
		await browser.type("[data-message]", text);
		await browser.click("[data-composer-send]");
	};
	const said = () => speech.heard.flatMap(({ frame }) => (frame.type === "speak" ? [frame.text] : []));
	const until = (count: number) => eventually(() => said().length >= count);

	await browser.wait(`document.querySelector('[data-read="off"]:not([disabled])')`);
	await browser.evaluate(HEARD);
	await send("Hello?");
	await browser.wait(`document.body.textContent.includes("An old answer.")`);
	await browser.click("[data-read]");
	await browser.wait(`document.querySelector('[data-read="on"]')`);
	assert.deepEqual(said(), []);
	await send("Go on.");
	await until(2);
	assert.deepEqual(said(), ["A new one.", "With code."]);
	await browser.wait("window.heard.length === 2");
	assert.deepEqual(await browser.evaluate("window.heard"), ["running", "running"]);
	await browser.wait(`document.querySelector('[data-read="on"]')`);

	speech.slow = true;
	await send("And?");
	await until(3);
	await browser.wait(`document.querySelector('[data-read="reading"]')`);
	await send("Never mind.");
	await eventually(() => speech.heard.at(-1)?.frame.type === "cancel");
	await browser.wait(`document.querySelector('[data-read="on"]')`);
	assert.deepEqual(browser.errors, []);
	assert.deepEqual(server.errors, []);
});

/** Keeps the state of the audio context of each sound the page starts, in `window.heard`. */
const HEARD = `(() => {
	window.heard = [];
	const start = AudioBufferSourceNode.prototype.start;
	AudioBufferSourceNode.prototype.start = function (...args) {
		window.heard.push(this.context.state);
		return start.apply(this, args);
	};
})()`;

/** Waits until `done`; the test's timeout is the guard. */
async function eventually(done: () => boolean): Promise<void> {
	while (!done()) await new Promise((resolve) => setTimeout(resolve, 10));
}
