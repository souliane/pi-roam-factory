// Puts a test's engine in the place of the shipped one: a small plugin, written into a folder of the test's own, that
// passes every question on to `globalThis.playedEngine`. The server runs in the test's process, so what the engine says
// can change at any time and lasts across a restart.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Engine } from "../engine-call.ts";

const NAME = "test.played-engine";

const SERVER = `
import { defineFacet, plugin } from "@earendil-works/pi-roam/v1";

const Engine = plugin("souliane.factory").registry("engine", { version: 1 });
const played = () => globalThis.playedEngine;

export default defineFacet((_host, self) => {
	self.contribute(Engine, {
		tick: (...given) => played().tick(...given),
		check: (...given) => played().check(...given),
		repositories: (...given) => played().repositories(...given),
		onGitHub: (...given) => played().onGitHub(...given),
		fullness: (...given) => played().fullness(...given),
		lookAtCode: (...given) => played().lookAtCode(...given),
		proposeCode: (...given) => played().proposeCode(...given),
		writeCopy: (...given) => played().writeCopy(...given),
		newestCopy: (...given) => played().newestCopy(...given),
		newestSkillSet: (...given) => played().newestSkillSet(...given),
		readSkillSet: (...given) => played().readSkillSet(...given),
		skillsFor: (...given) => played().skillsFor(...given),
		setUp: (...given) => played().setUp(...given),
	});
});
`;

/** Writes the plugin below `root`; answers its folder. */
export function playedEnginePlugin(root: string): string {
	const folder = join(root, "played-engine");
	mkdirSync(folder, { recursive: true });
	const about = { name: NAME, version: "0.0.0", title: "Played engine", description: "Plays the engine in a test." };
	writeFileSync(join(folder, "plugin.json"), JSON.stringify(about));
	writeFileSync(
		join(folder, "plugin.ts"),
		`import { plugin } from "@earendil-works/pi-roam/v1";\nexport const playedEnginePlugin = plugin("${NAME}");\n`,
	);
	writeFileSync(join(folder, "server.ts"), SERVER);
	return folder;
}

/** Has every question answered by `engine` from now on. */
export function play(engine: Engine): void {
	(globalThis as { playedEngine?: Engine }).playedEngine = engine;
}
