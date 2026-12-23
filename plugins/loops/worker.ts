// The plugin on a session's worker: the tool a loop's session hands its result in with, there only while it holds the
// result thing.

import { agentTool, defineFacet, obj } from "@earendil-works/pi-roam/v1";
import { answered, defineTool, thingHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { onlyTools } from "../shared/fence/tools.ts";
import { HandIn, ResultKind } from "./result.ts";

const HAND_IN = agentTool(ResultKind.name, "hand-in");

export default defineFacet((_host, self) => {
	thingHarness(self, ResultKind, (things) => {
		const held = things.at(-1);
		if (held === undefined) return {};
		return {
			hooks: [onlyTools(HAND_IN)],
			description: "Hands in the result of the loop this session was started for.",
			tools: [
				defineTool({
					name: HAND_IN,
					description:
						"Hands in your result. Call it once, as your last step; a second call replaces the first. `title`: one line " +
						"with the most important thing. `text`: the result, in Markdown; it is kept as a document and a person is " +
						"told. `nothing_new: true` when there is nothing worth telling: then nobody is told and `text` may be empty.",
					parameters: HandIn,
					structuredOutputSchema: obj({}),
					direct: true,
					execute: async (result, _api, context) => {
						const { handIn } = held.ref;
						if (handIn === undefined) throw new Error("This session may not hand in a result any more.");
						await handIn(result, context);
						return answered({});
					},
				}),
			],
		};
	});
});
