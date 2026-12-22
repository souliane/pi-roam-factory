// The tool of an own loop's session: hands in its result. It is there only where the result thing is.

import { agentTool, type FacetSelf, obj } from "@earendil-works/pi-roam/v1";
import { answered, defineTool, thingHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { onlyTools } from "./fence/tools.ts";
import { HandIn, ResultKind } from "./own-loop-result.ts";

const HAND_IN = agentTool(ResultKind.name, "hand-in");

export function giveResultTool(self: FacetSelf): void {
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
						await held.ref.handIn!(result, context);
						return answered({});
					},
				}),
			],
		};
	});
}
