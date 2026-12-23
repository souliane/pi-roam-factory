// Which tools a session of ours may call. What that means in a real session is in `place.test.ts`.
import assert from "node:assert/strict";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { questionTools } from "../../inbox/tools.ts";
import { onlyTools } from "../../shared/fence/tools.ts";

it("the tools of a session of ours are the open ones and its own, and nothing else, whatever Pi or a plugin brings", async () => {
	// Cast: a hook tells nothing of its handlers' types.
	const { beforeTool } = onlyTools("acme__report").handlers as {
		beforeTool: (...given: unknown[]) => Promise<unknown>;
	};
	const isOpen = async (name: string) => (await beforeTool({ name, arguments: {} }, {}, context)) === undefined;
	// From the plugin itself: a tool that it gets later is open, too, or this fails.
	const inbox = questionTools().map(({ name }) => name);
	assert.ok(inbox.length >= 4, inbox.join());
	const open = ["bash", "codemode", "acme__report", "pi__things__workspace__ask", ...inbox];
	const closed = ["mcp__notion__search", "pi__control__plugins__install", "pi__ports__forwards__open", "tomorrow"];
	for (const name of open) assert.equal(await isOpen(name), true, name);
	for (const name of closed) assert.equal(await isOpen(name), false, name);
});
