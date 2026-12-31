// The plugin on a session's worker: the report tools, each only while its thing is held, which is only in a session
// the factory started for that, and more tries of its model there; and the tools of a factory for any other.

import {
	type AnyKind,
	agentTool,
	type Context,
	contribute,
	defineFacet,
	type FacetSelf,
	forbidden,
	obj,
	type Reference,
	type Schema,
} from "@earendil-works/pi-roam/v1";
import {
	answered,
	defineTool,
	type HarnessPart,
	HarnessSettings,
	type HeldThing,
	HeldThings,
	thingHarness,
	thingTools,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { processorsHook } from "../shared/fence/processors.ts";
import { onlyThese, onlyTools } from "../shared/fence/tools.ts";
import { AdviceKind, QuestionKind } from "./advice.ts";
import { ASK_FIRST } from "./advice-names.ts";
import { advicePart, questionPart } from "./advice-worker.ts";
import { chatTools } from "./chat-tools.ts";
import { FactoryKind } from "./contract.ts";
import { closeChats } from "./hand-over-worker.ts";
import { namesHook } from "./names-hook.ts";
import { factoryPlugin } from "./plugin.ts";
import {
	CodeKind,
	HandedPull,
	NothingToDo,
	RepairReport,
	ReviewKind,
	ReviewReport,
	SecondReport,
	SecondReviewKind,
	ShipKind,
	StrangersReport,
} from "./reports.ts";
import { mentionStatus, statusTool } from "./status-tool.ts";
import { LOOK_LIMITS, Look, Seen, StrangerReviewKind } from "./stranger-review.ts";
import { timeLimitHook } from "./time-limit-hook.ts";

const REPORT = agentTool(ReviewKind.name, "report");
const SECOND = agentTool(SecondReviewKind.name, "report");
const LOOK = agentTool(StrangerReviewKind.name, "look");
const STRANGER_REPORT = agentTool(StrangerReviewKind.name, "report");
const PULL_REQUEST = agentTool(CodeKind.name, "pull-request");
const NOTHING_TO_DO = agentTool(CodeKind.name, "nothing-to-do");
const ANSWERS = agentTool(ShipKind.name, "answers");

/** A session that holds one of these was started for a piece of the factory's work. */
const WORK = [CodeKind, ReviewKind, SecondReviewKind, ShipKind, StrangerReviewKind];

/**
 * Pi's own three tries are over after some 14 seconds, and then the whole factory pauses. These take some ten minutes:
 * the first after 2 seconds, each twice as long, a minute at most.
 */
const PATIENT = { retry: { enabled: true, maxRetries: 14, baseDelayMs: 2000, maxAgentDelayMs: 60_000 } };

const REVIEW =
	"Hands in your review of the commit you were given. Call it once, as your last step; a second call " +
	"replaces the first. The factory posts it on GitHub: never post it yourself. `verdict` is `changes` when a " +
	"finding is `blocking`, else `pass`. `asked`: one line for each thing that was asked for. `proof`: the " +
	"change's tests you ran on the code without the change, and whether they fail there. Each new behaviour " +
	"asked for needs one that does; one that passes there, too, says in `guards` what it holds. Or " +
	"`no_proof`: why no test is possible. `weakened`: for each id in the facts' `weakened`, why it is right. `seen`: each " +
	"page people see something new of, as pictures in your folder before and after, or `not_seen`: why there is nothing " +
	"to see. A finding that " +
	"describes a security weakness or exposed data is `private`, and says in `key_got_out` whether somebody has to " +
	"replace a key: say it there only, never in `summary`, " +
	"`asked` or `how`. `description`: with a `pass`, the whole new text of the pull request when the facts say " +
	"`body_is_ours` and the old one is wrong. A `pass` that lacks something is refused with what it lacks.";

export default defineFacet((host, self) => {
	closeChats(host);
	patience(host);
	whileHeld(self, ReviewKind, (ref) => ({
		hooks: [timeLimitHook, namesHook(() => ref.names?.value ?? {}), onlyTools(REPORT), processorsHook],
		description: "Hands in the verdict of the review this session was started for.",
		tools: [handInTool(REPORT, REVIEW, ReviewReport, ref.handIn)],
	}));
	whileHeld(self, SecondReviewKind, (ref) => ({
		hooks: [timeLimitHook, namesHook(() => ref.names?.value ?? {}), onlyTools(SECOND), processorsHook],
		description: "Hands in the verdict of the second look this session was started for.",
		tools: [secondTool(ref)],
	}));
	whileHeld(self, StrangerReviewKind, (ref) => ({
		hooks: [onlyThese(LOOK, STRANGER_REPORT)],
		description: "Shows the change this session was started to review, and hands in the verdict.",
		tools: [handInTool(STRANGER_REPORT, REVIEW, StrangersReport, ref.handIn), lookTool(ref)],
	}));
	whileHeld(self, CodeKind, (ref) => ({
		hooks: [
			timeLimitHook,
			namesHook(() => ref.names?.value ?? {}),
			onlyTools(PULL_REQUEST, NOTHING_TO_DO, ASK_FIRST),
			processorsHook,
		],
		description: "Hands in what came of the work this session was started for.",
		tools: [pullRequestTool(ref), nothingToDoTool(ref)],
	}));
	whileHeld(self, ShipKind, (ref) => ({
		hooks: [timeLimitHook, namesHook(() => ref.names?.value ?? {}), onlyTools(ANSWERS, ASK_FIRST), processorsHook],
		description: "Hands in what this session, which repairs a pull request, has to say about it.",
		tools: [answersTool(ref)],
	}));
	whileHeld(self, QuestionKind, questionPart);
	whileHeld(self, AdviceKind, advicePart);
	mentionStatus(self);
	thingTools(self, FactoryKind, {
		description:
			"The factory: loops that build, review and merge on GitHub repositories, and tickets for several of them.",
		tools: () => [statusTool(), ...chatTools()],
	});
});

/** Gives a session what `part` says while it holds the thing of its work, of `Kind`. */
function whileHeld<Kind extends AnyKind>(
	self: FacetSelf,
	Kind: Kind,
	part: (ref: HeldThing<Kind>["ref"]) => HarnessPart,
): void {
	thingHarness(self, Kind, (things): HarnessPart => {
		const held = things.at(-1);
		return held === undefined ? {} : part(held.ref);
	});
}

/** Has the sessions of the factory's work, and no other, try longer while their model gives no answer. */
function patience(host: Parameters<typeof closeChats>[0]): void {
	contribute(host, factoryPlugin.id("patience"), (part) => {
		const held = part.registry(HeldThings);
		const settings = part.derive([held], ([now]) =>
			WORK.some(({ name }) => now?.things.get(name)?.length) ? PATIENT : {},
		);
		part.contribute(HarnessSettings, settings);
	});
}

/** A tool whose arguments are handed in as they are. */
function handInTool<Report extends object>(
	name: string,
	description: string,
	parameters: Schema<Report>,
	handIn: ((report: Report, ctx: Context) => Promise<null>) | undefined,
) {
	return defineTool({
		name,
		description,
		parameters,
		structuredOutputSchema: obj({}),
		direct: true,
		execute: async (report, _api, context) => {
			await granted(handIn)(report, context);
			return answered({});
		},
	});
}

/** Hands in a built pull request. */
function pullRequestTool(ref: Partial<Pick<Reference<typeof CodeKind.contract>, "handIn">>) {
	const description =
		"Hands in the title and the text of your pull request, once your branch is pushed. The factory opens it: " +
		"never open it or write on GitHub yourself. The text is public Markdown; `Closes #…` is added for you. " +
		'`others`: how others solve it, what you took and left out and why; or "not looked, since …". ' +
		"Call it as your last step; a second call replaces the first.";
	return handInTool(PULL_REQUEST, description, HandedPull, ref.handIn);
}

/** Says that a repository needs no change. */
function nothingToDoTool(ref: Partial<Pick<Reference<typeof CodeKind.contract>, "nothingToDo">>) {
	const description =
		"Says that this repository needs no change for the work you were given: it is done already, or doesn't " +
		"concern it. `reason` says why in one or two sentences, with the file that shows it. Then end your turn.";
	return handInTool(NOTHING_TO_DO, description, NothingToDo, ref.nothingToDo);
}

/** Hands in what a repair answers to the findings. */
function answersTool(ref: Partial<Pick<Reference<typeof ShipKind.contract>, "handIn">>) {
	const description =
		"Hands in an answer to each of the facts' `findings` (`thread`: its id) and `remarks` (`thread`: null), " +
		"once your repair is pushed: fixed, or not changed and why. `description`: the whole new text of the pull " +
		"request when `body_is_ours` and the old one no longer holds; null: it still holds. The factory posts all of " +
		"it: never write on GitHub yourself. Call it as your last step; a second call replaces the first.";
	return handInTool(ANSWERS, description, RepairReport, ref.handIn);
}

/** A member of the session's own thing; a call without it says so instead of ending as a crash. */
function granted<T>(member: T | undefined): T {
	if (member === undefined) throw forbidden("souliane.factory: this session may not hand in anything any more");
	return member;
}

/** Hands in what a second look found. */
function secondTool(ref: Partial<Pick<Reference<typeof SecondReviewKind.contract>, "handIn">>) {
	const description =
		"Hands in what you found out about the commit you were given: mistakes with security and money alone. Call it " +
		"once, as your last step; a second call replaces the first. The factory posts it on GitHub: never post it " +
		"yourself. `verdict` is `changes` when a finding is `blocking`, else `pass`. A finding that describes a security " +
		"weakness or exposed data is `private`, and says in `key_got_out` whether somebody has to replace a key: say it " +
		"there only, never in `summary`.";
	return handInTool(SECOND, description, SecondReport, ref.handIn);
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
