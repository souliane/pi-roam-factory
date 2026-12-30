// What Pi makes of the plugins as they are installed, the whole repository at once. All of them are built for the page;
// and the engine runs built, which shortens the names of functions and classes. Its words must not come from them.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { testServer } from "@earendil-works/pi-roam/v1/testing";
import { REPOSITORY } from "../../shared/test/repository.ts";
import type { Step } from "../engine/shapes.ts";
import type { Engine } from "../engine-call.ts";
import { PASS, Shop } from "./engine/shop.ts";

const NAME = "test.built-engine";
const SERVER = `
import { contribute, defineFacet, plugin } from "@earendil-works/pi-roam/v1";

const Engine = plugin("souliane.factory").registry("engine", { version: 1 });

export default defineFacet((host) => {
	contribute(host, "${NAME}.reader", (self) => {
		globalThis.builtEngine = self.registry(Engine);
	});
});
`;

it("every plugin is built for the page, too", async (t) => {
	const server = await testServer({ plugins: [REPOSITORY] }, context);
	t.after(() => server.close(context));
	// Pi builds a page's part when somebody asks for the page: until then a fault in it shows nowhere.
	const page = await (await fetch(`http://127.0.0.1:${server.port}/`)).text();
	assert.match(page, /~plugins~factory\./, "our plugins are among what was built");
	assert.deepEqual(server.errors, []);
});

it("the built engine gives each step's reason in words", async (t) => {
	const folder = mkdtempSync(join(tmpdir(), "built-engine-"));
	t.after(() => rmSync(folder, { recursive: true, force: true }));
	const about = {
		name: NAME,
		version: "0.0.0",
		title: "Built engine",
		description: "Hands the built engine to a test.",
	};
	writeFileSync(join(folder, "plugin.json"), JSON.stringify(about));
	writeFileSync(
		join(folder, "plugin.ts"),
		`import { plugin } from "@earendil-works/pi-roam/v1";\nexport const builtEnginePlugin = plugin("${NAME}");\n`,
	);
	writeFileSync(join(folder, "server.ts"), SERVER);
	const server = await testServer({ plugins: [REPOSITORY, folder] }, context);
	t.after(() => server.close(context));

	const shop = new Shop(t);
	shop.engine = (globalThis as unknown as { builtEngine: { value: Engine } }).builtEngine.value.tick;
	assert.notEqual(shop.engine.name, "tick", "it is the built one");
	const steps: Step[] = [];
	shop.addIssue();
	steps.push(...(await shop.tick("code")).steps);
	shop.addPull();
	steps.push(...(await shop.finish("code", 7)).steps);
	steps.push(...(await shop.tick("review")).steps);
	steps.push(...(await shop.finish("review", 12, PASS)).steps);
	steps.push(...(await shop.tick("ship")).steps);

	assert.deepEqual(
		steps.map(({ from, to, only }) => `${from} > ${to}: ${only}`),
		[
			"found > building: nothing blocks it and an agent may start",
			"building > proposed: its pull is open",
			"found > reviewing: its checks allow a review and an agent may start",
			"reviewing > ready: the review passed",
			"ready > asked-to-merge: it may be merged",
		],
	);
});
