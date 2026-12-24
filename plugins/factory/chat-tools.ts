// The tools with which a chat looks after the factory's work: a ticket, one piece of it whole, another try, a stop.

import {
	agentTool,
	arr,
	type Context,
	type Ctx,
	obj,
	type PiRoamPrincipal,
	str,
	Workspace,
} from "@earendil-works/pi-roam/v1";
import { chord } from "@earendil-works/pi-roam/v1/worker";
import { answered, defineTool, getThingWith } from "@earendil-works/pi-roam/v1/worker/harness";
import { FactoryId, FactoryKind, NEW_TICKET, RepositoryName, TicketId, WORK_ASKED } from "./contract.ts";

type Held = Awaited<ReturnType<typeof getThingWith<typeof FactoryKind, "write">>>;

const WHICH =
	"`number`: of the issue or the pull request; or `key`, as `work` tells it, for work that has no number yet.";
const PARAMETERS = obj({ factory: FactoryId, ...WORK_ASKED });

/** `souliane__factory__factory__create_ticket`, `…__work`, `…__try_again` and `…__stop`. */
export function chatTools() {
	return [createTicket(), workTool(), tryAgainTool(), stopTool()];
}

/** Asks a factory something in the name of the chat's agent; refused to one that may not write to it. */
function ask<Said>(
	factory: FactoryId,
	context: Context,
	what: (held: Held, ctx: Ctx<PiRoamPrincipal>) => Promise<Said>,
): Promise<Said> {
	return chord(async (ctx) => what(await getThingWith(FactoryKind, factory, "write", ctx), ctx), context);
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
			answered(await ask(factory, context, (held, ctx) => held.work(asked, ctx))),
	});
}

function tryAgainTool() {
	return defineTool({
		name: "try-again",
		description:
			"Answers a card that asks whether to try again with yes, and the card goes. What was set aside is tried again at " +
			"once, before all else; where a card asks about several, only a person answers. Once the cause is gone, not to see " +
			`whether it helps: each try costs an agent's work. ${WHICH} Without both: the setup of the repository, where that ` +
			"failed. Refused where nothing asks for it; a merge is a person's to answer.",
		parameters: PARAMETERS,
		structuredOutputSchema: obj({}),
		execute: async ({ factory, ...asked }, _api, context) => {
			await ask(factory, context, (held, ctx) => held.tryAgain(asked, ctx));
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
			await ask(factory, context, (held, ctx) => held.stop(asked, ctx));
			return answered({});
		},
	});
}

/** `souliane__factory__factory__create_ticket`: a job for several repositories at once. */
function createTicket() {
	return defineTool({
		name: "create-ticket",
		description:
			"Writes a ticket in a factory: one job for several repositories at once, for which the factory opens one pull " +
			"request in each. Only when a person told you to. The ticket itself is not posted on GitHub. `factory` from " +
			`\`${agentTool(Workspace.name, "things")}({ kind: "souliane__factory__factory" })\`. \`text\` is all the agents ` +
			"get: say what must be true afterwards. `repositories`: names as `owner/name` from its list, or `public` or " +
			"`all` for those of its list. Answers `{ ticket, repositories }`.",
		parameters: obj({ factory: FactoryId, ...NEW_TICKET }),
		structuredOutputSchema: obj({ ticket: TicketId, repositories: arr(RepositoryName) }),
		execute: async ({ factory, ...ticket }, _api, context) =>
			answered(await ask(factory, context, (held, ctx) => held.createTicket(ticket, ctx))),
	});
}
