// A model provider of the story: Pi Roam's own for tests, under a name of its own and with models as people know them,
// so that the settings show a chosen model.

import { cp, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
	BACKGROUND_CONTEXT as context,
	type KindName,
	until,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { ids, type OpenedPage, TEST_MODEL_PROVIDER } from "@earendil-works/pi-roam/v1/testing";

const NAME = "acme.models";

/** Puts the plugin into `folder`; answers where it is. */
export async function modelsPlugin(folder: string): Promise<string> {
	const copy = join(folder, "models");
	await cp(TEST_MODEL_PROVIDER, copy, { recursive: true });
	await changed(join(copy, "plugin.json"), {
		'"pi.test-model-provider"': `"${NAME}", "version": "1.0.0", "license": "MIT"`,
	});
	await changed(join(copy, "contract.ts"), {
		'plugin("pi.test-model-provider")': `plugin("${NAME}")`,
		'["faux-1", "faux-thinking"]': '["claude-sonnet", "claude-opus"]',
		"name: id,": 'name: id === "claude-sonnet" ? "Claude Sonnet" : "Claude Opus",',
		'id === "faux-thinking"': 'id === "claude-opus"',
	});
	return copy;
}

/** Replaces each text once; one that isn't there is Pi Roam's change, and said. */
export async function changed(file: string, texts: Readonly<Record<string, string>>): Promise<void> {
	let text = await readFile(file, "utf8");
	for (const [from, to] of Object.entries(texts)) {
		if (!text.includes(from)) throw new Error(`${file} has no ${from} any more`);
		text = text.replace(from, to);
	}
	await writeFile(file, text);
}

/** Makes the provider as the person of `page`, and chooses its larger model. */
export async function chosenModel({ server, as }: OpenedPage, workspace: WorkspaceId): Promise<ModelChoice> {
	const { thing } = await (await server.client(as, context)).root(async (ctx) => {
		const place = await ctx.get(Workspace, { workspace });
		await until(place.state, () => withTicks(place, "make") !== undefined, ctx);
		return withTicks(place, "make")!.makeThing({ kind: `${NAME}.faux` as KindName, name: "Claude", input: {} }, ctx);
	}, context);
	return {
		provider: thing as unknown as ModelChoice["provider"],
		model: ids.model("claude-opus"),
		thinking: "high",
	};
}
