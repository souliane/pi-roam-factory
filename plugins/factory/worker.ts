// The plugin on a session's worker: the report tools, each only while its thing is held, which is only in a session
// the factory started for that; and the tool that writes a ticket, for a person who tells their agent to.

import { agentTool, arr, defineFacet, forbidden, obj, type Reference, Workspace } from "@earendil-works/pi-roam/v1";
import { chord } from "@earendil-works/pi-roam/v1/worker";
import {
	answered,
	defineTool,
	getThingWith,
	thingHarness,
	thingTools,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { onlyThese, onlyTools } from "../shared/fence/tools.ts";
import { chatTools } from "./chat-tools.ts";
import { FactoryId, FactoryKind, NEW_TICKET, RepositoryName, TicketId } from "./contract.ts";
import { closeChats } from "./hand-over-worker.ts";
import { namesHook } from "./names-hook.ts";
import {
	CheckKind,
	CheckReport,
	CodeKind,
	NothingToDo,
	PullRequest,
	RepairReport,
	ReviewKind,
	ReviewReport,
	ShipKind,
	StrangersReport,
} from "./reports.ts";
import { mentionStatus, statusTool } from "./status-tool.ts";
import { LOOK_LIMITS, Look, Seen, StrangerReviewKind } from "./stranger-review.ts";

const REPORT = agentTool(ReviewKind.name, "report");
const LOOK = agentTool(StrangerReviewKind.name, "look");
const STRANGER_REPORT = agentTool(StrangerReviewKind.name, "report");
const CHECKED = agentTool(CheckKind.name, "report");
const PULL_REQUEST = agentTool(CodeKind.name, "pull-request");
const NOTHING_TO_DO = agentTool(CodeKind.name, "nothing-to-do");
const ANSWERS = agentTool(ShipKind.name, "answers");

export default defineFacet((host, self) => {
	closeChats(host);
	thingHarness(self, ReviewKind, (things) => {
		const held = things.at(-1);
		if (held === undefined) return {};
		return {
			hooks: [namesHook(() => held.ref.names?.value ?? {}), onlyTools(REPORT)],
			description: "Hands in the verdict of the review this session was started for.",
			tools: [reportTool(REPORT, ReviewReport, held.ref)],
		};
	});
	thingHarness(self, StrangerReviewKind, (things) => {
		const held = things.at(-1);
		if (held === undefined) return {};
		return {
			hooks: [onlyThese(LOOK, STRANGER_REPORT)],
			description: "Shows the change this session was started to review, and hands in the verdict.",
			tools: [reportTool(STRANGER_REPORT, StrangersReport, held.ref), lookTool(held.ref)],
		};
	});
	thingHarness(self, CheckKind, (things) => {
		const held = things.at(-1);
		if (held === undefined) return {};
		return {
			hooks: [namesHook(() => held.ref.names?.value ?? {}), onlyTools(CHECKED)],
			description: "Hands in what the look before building found, which this session was started for.",
			tools: [checkedTool(held.ref)],
		};
	});
	thingHarness(self, CodeKind, (things) => {
		const held = things.at(-1);
		if (held === undefined) return {};
		return {
			hooks: [namesHook(() => held.ref.names?.value ?? {}), onlyTools(PULL_REQUEST, NOTHING_TO_DO)],
			description: "Hands in what came of the work this session was started for.",
			tools: [pullRequestTool(held.ref), nothingToDoTool(held.ref)],
		};
	});
	thingHarness(self, ShipKind, (things) => {
		const held = things.at(-1);
		if (held === undefined) return {};
		return {
			hooks: [namesHook(() => held.ref.names?.value ?? {}), onlyTools(ANSWERS)],
			description: "Hands in what this session, which repairs a pull request, has to say about it.",
			tools: [answersTool(held.ref)],
		};
	});
	mentionStatus(self);
	thingTools(self, FactoryKind, {
		description:
			"The factory: loops that build, review and merge on GitHub repositories, and tickets for several of them.",
		tools: () => [statusTool(), createTicket(), ...chatTools()],
	});
});

/** Hands in what a check before building found. */
function checkedTool(ref: Partial<Pick<Reference<typeof CheckKind.contract>, "handIn">>) {
	return defineTool({
		name: CHECKED,
		description:
			"Hands in what you found out about the wish you were given. Call it once, as your last step; a second call " +
			"replaces the first. `verdict` is `go` unless you can show a reason for another. `differently` needs " +
			"`instead`: the better way. `context`: what the builder should know and where it stands, at most ten lines. " +
			"`could_not_read`: what you wanted to read and couldn't. The builder gets it, and with any verdict but `go` a " +
			"person; nothing of it is posted.",
		parameters: CheckReport,
		structuredOutputSchema: obj({}),
		direct: true,
		execute: async (found, _api, context) => {
			await granted(ref.handIn)(found, context);
			return answered({});
		},
	});
}

/** Hands in a built pull request. */
function pullRequestTool(ref: Partial<Pick<Reference<typeof CodeKind.contract>, "handIn">>) {
	return defineTool({
		name: PULL_REQUEST,
		description:
			"Hands in the title and the text of your pull request, once your branch is pushed. The factory opens it: " +
			"never open it or write on GitHub yourself. The text is public Markdown; `Closes #…` is added for you. " +
			"Call it as your last step; a second call replaces the first.",
		parameters: PullRequest,
		structuredOutputSchema: obj({}),
		direct: true,
		execute: async (pull, _api, context) => {
			await granted(ref.handIn)(pull, context);
			return answered({});
		},
	});
}

/** Says that a repository needs no change. */
function nothingToDoTool(ref: Partial<Pick<Reference<typeof CodeKind.contract>, "nothingToDo">>) {
	return defineTool({
		name: NOTHING_TO_DO,
		description:
			"Says that this repository needs no change for the work you were given: it is done already, or doesn't " +
			"concern it. `reason` says why in one or two sentences, with the file that shows it. Then end your turn.",
		parameters: NothingToDo,
		structuredOutputSchema: obj({}),
		direct: true,
		execute: async (nothing, _api, context) => {
			await granted(ref.nothingToDo)(nothing, context);
			return answered({});
		},
	});
}

/** Hands in what a repair answers to the findings. */
function answersTool(ref: Partial<Pick<Reference<typeof ShipKind.contract>, "handIn">>) {
	return defineTool({
		name: ANSWERS,
		description:
			"Hands in an answer to each of the facts' `findings` (`thread`: its id) and `remarks` (`thread`: null), " +
			"once your repair is pushed: fixed, or not changed and why. `description`: the whole new text of the pull " +
			"request when `body_is_ours` and the old one no longer holds; null: it still holds. The factory posts all of " +
			"it: never write on GitHub yourself. Call it as your last step; a second call replaces the first.",
		parameters: RepairReport,
		structuredOutputSchema: obj({}),
		direct: true,
		execute: async (answers, _api, context) => {
			await granted(ref.handIn)(answers, context);
			return answered({});
		},
	});
}

/** A member of the session's own thing; a call without it says so instead of ending as a crash. */
function granted<T>(member: T | undefined): T {
	if (member === undefined) throw forbidden("souliane.factory: this session may not hand in anything any more");
	return member;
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
			answered(
				await chord(
					async (ctx) => (await getThingWith(FactoryKind, factory, "write", ctx)).createTicket(ticket, ctx),
					context,
				),
			),
	});
}

/** Hands in a review's verdict through `ref`'s thing. */
function reportTool(
	name: string,
	parameters: typeof ReviewReport | typeof StrangersReport,
	ref: Partial<Pick<Reference<typeof ReviewKind.contract>, "handIn">>,
) {
	return defineTool({
		name,
		description:
			"Hands in your review of the commit you were given. Call it once, as your last step; a second call " +
			"replaces the first. The factory posts it on GitHub: never post it yourself. `verdict` is `changes` when a " +
			"finding is `blocking`, else `pass`. `asked`: one line for each thing that was asked for. `proof`: the " +
			"change's tests you ran on the code without the change, and whether they fail there. Each new behaviour " +
			"asked for needs one that does; one that passes there, too, says in `guards` what it holds. Or " +
			"`no_proof`: why no test is possible. `weakened`: for each id in the facts' `weakened`, why it is right. `seen`: each " +
			"page people see something new of, as pictures in your folder before and after, or `not_seen`: why there is nothing " +
			"to see. A finding that " +
			"describes a security weakness or exposed data is `private`: say it there only, never in `summary`, " +
			"`asked` or `how`. `description`: with a `pass`, the whole new text of the pull request when the facts say " +
			"`body_is_ours` and the old one is wrong. A `pass` that lacks something is refused with what it lacks.",
		parameters,
		structuredOutputSchema: obj({}),
		direct: true,
		execute: async (report, _api, context) => {
			await granted(ref.handIn)(report, context);
			return answered({});
		},
	});
}

/** Shows a stranger's change. */
function lookTool(ref: Partial<Pick<Reference<typeof StrangerReviewKind.contract>, "look">>) {
	return defineTool({
		name: LOOK,
		description:
			"Shows the whole change when `path` is left out; else a file of the repository with the change in it, or a " +
			"folder's names (`.`: its top). Lines carry their numbers. `next`: hand it back as `from` to read on.",
		parameters: Look,
		structuredOutputSchema: Seen,
		outputLimits: LOOK_LIMITS,
		direct: true,
		execute: async (look, _api, context) => answered(await granted(ref.look)(look, context)),
	});
}
