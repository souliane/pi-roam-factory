// The plugin on a session's worker: the agents' tools (`tools.ts`), `ask` installed while its switch is on, and the
// always-installed rule that makes them the agents' one way to ask a person (`inbox-rule.ts`).

import { contribute, defineFacet } from "@earendil-works/pi-roam/v1";
import { HarnessPlugins, switchedTools, switchesTools } from "@earendil-works/pi-roam/v1/worker/harness";
import { ASK_SWITCHES, QuestionsKind } from "./contract.ts";
import { askRule } from "./inbox-rule.ts";
import { inboxPlugin } from "./plugin.ts";
import { askTool, openTool, settleTool, TOOLS_DESCRIPTION, TOOLS_INSTRUCTIONS } from "./tools.ts";

export default defineFacet((host, self) => {
	switchedTools(self, QuestionsKind, [askTool(), openTool(), settleTool()]);
	switchesTools(self, QuestionsKind, {
		description: TOOLS_DESCRIPTION,
		instructions: TOOLS_INSTRUCTIONS,
		names: ASK_SWITCHES,
		seed: "Ask with choices",
	});
	// Always installed, whatever is held: the prompt rule and the gate on the built-in ask, each acting only while
	// the ask tool is one the agent can call.
	contribute(host, inboxPlugin.id("rule"), (part) => {
		part.contribute(HarnessPlugins, [askRule()]);
	});
});
