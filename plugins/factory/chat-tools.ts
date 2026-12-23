// The tools with which a chat looks after the factory's work: one piece of it whole, another try, a stop.

import { obj, str } from "@earendil-works/pi-roam/v1";
import { chord } from "@earendil-works/pi-roam/v1/worker";
import { answered, defineTool, getThingWith } from "@earendil-works/pi-roam/v1/worker/harness";
import { FactoryId, FactoryKind, WORK_ASKED } from "./contract.ts";

const WHICH =
	"`number`: of the issue or the pull request; or `key`, as `work` tells it, for work that has no number yet.";
const PARAMETERS = obj({ factory: FactoryId, ...WORK_ASKED });

/** `souliane__factory__factory__work`, `…__try_again` and `…__stop`. */
export function chatTools() {
	return [workTool(), tryAgainTool(), stopTool()];
}

function workTool() {
	return defineTool({
		name: "work",
		description:
			"One piece of work whole: where it stands and why, the steps it took, and from GitHub the text of the issue or " +
			"pull request, the reviews, the newest comments and the checks. Read it before you say why something stands " +
			`still, or to read an issue or a pull request at all. ${WHICH} Answers \`{ text }\`, Markdown.`,
		parameters: PARAMETERS,
		structuredOutputSchema: obj({ text: str() }),
		execute: async ({ factory, ...asked }, _api, context) =>
			answered(
				await chord(
					async (ctx) => (await getThingWith(FactoryKind, factory, "write", ctx)).work(asked, ctx),
					context,
				),
			),
	});
}

function tryAgainTool() {
	return defineTool({
		name: "try-again",
		description:
			"Answers a card that asks whether to try again with yes, and the card goes. Once the cause is gone, not to see " +
			`whether it helps: each try costs an agent's work. ${WHICH} Without both: the setup of the repository, where that ` +
			"failed. Refused where nothing asks for it; a merge is a person's to answer.",
		parameters: PARAMETERS,
		structuredOutputSchema: obj({}),
		execute: async ({ factory, ...asked }, _api, context) => {
			await chord(
				async (ctx) => (await getThingWith(FactoryKind, factory, "write", ctx)).tryAgain(asked, ctx),
				context,
			);
			return answered({});
		},
	});
}

function stopTool() {
	return defineTool({
		name: "stop",
		description:
			"Stops the agent that works on something now, when the person says so or it plainly does the wrong thing. What it " +
			`did stays, and the factory asks the person how it goes on. ${WHICH}`,
		parameters: PARAMETERS,
		structuredOutputSchema: obj({}),
		execute: async ({ factory, ...asked }, _api, context) => {
			await chord(async (ctx) => (await getThingWith(FactoryKind, factory, "write", ctx)).stop(asked, ctx), context);
			return answered({});
		},
	});
}
