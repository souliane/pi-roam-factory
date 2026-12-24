// The agents' four tools over the Inbox, in the tools kind's namespace `souliane__inbox__questions`.
//
// `ask` raises the card from its own call (so it shows under the call, and the session may withdraw it), gives the
// question to the server, which follows it (`store.ts`), and answers its receipt: the run goes on, and the answer comes
// later as an input. `open` lists what is still open. `settle` closes a question a person answered in the chat: the
// answer is recorded first, then the card withdrawn, so a card answered meanwhile keeps its own answer.
// `withdraw` takes a needless question back in the same two steps, with a reason in place of the answer.
//
// All four are replay safe: a raise from the same call returns its request, a question is kept once, and an answer is
// recorded and a card withdrawn as often as it takes.

import {
	arr,
	type Context,
	type Ctx,
	described,
	forbidden,
	obj,
	opt,
	PersonId,
	type PiRoamPrincipal,
	type Reference,
	type SessionId,
	SessionRequestReceipt,
	SessionRequestWrites,
	str,
} from "@earendil-works/pi-roam/v1";
import { conversationKey, inputAuthor } from "@earendil-works/pi-roam/v1/harness";
import {
	chord,
	type EntryId,
	type EntryRecord,
	raiseAsAgents,
	type ToolExecutionApi,
} from "@earendil-works/pi-roam/v1/worker";
import { answered, defineTool } from "@earendil-works/pi-roam/v1/worker/harness";
import { ANSWER_LEAD } from "./answer.ts";
import {
	ASK_TOOL,
	CHOICE_MAX,
	CHOICES_MAX,
	ChoiceQuestion,
	InboxAnswer,
	OPEN_TOOL,
	QUESTION_MAX,
	SETTLE_TOOL,
	WITHDRAW_TOOL,
} from "./contract.ts";
import { textReader } from "./links.ts";
import { AnswerText, notOpenHere, Reason, RequestKey, SessionQuestions } from "./own.ts";

/** The namespace's one line in every request's `codemode` section. */
export const TOOLS_DESCRIPTION =
	"Ask the person a question in their Inbox (choices to pick, and always a box for any other answer), list your open " +
	"questions, settle one they answered in the chat, and take back one that became needless.";

/** What every tool of the namespace needs, on demand (`api("souliane__inbox__questions")`). */
export const TOOLS_INSTRUCTIONS =
	"Asking never waits: the answer comes to this conversation later, as a message. Work on what doesn't depend on it, " +
	"else end your turn; never poll.";

/** Why the request is raised, as its card and the Inbox show it, when the agent gives none. */
const DEFAULT_WHY = "An agent asks you a question.";

/** The longest `why`. */
const WHY_MAX = 500;

/** How many entries a step of `personWroteSince`'s walk reads. */
const PAGE = 50;

const OpenQuestion = obj({
	request: described(RequestKey, "What `settle` and `withdraw` take."),
	question: str(),
	choices: opt(arr(str())),
});

/** Every tool the plugin gives the agents. */
export function questionTools() {
	return [askTool(), openTool(), settleTool(), withdrawTool()];
}

/** `souliane__inbox__questions__ask`: raises the card and answers its receipt. */
function askTool() {
	return defineTool({
		name: ASK_TOOL,
		description:
			"Asks the person a question in their Inbox and returns at once with `{ request, status }`; you go on working. " +
			"With `choices` they see radio buttons and, always, a text box for any other answer, so a free-text reply is " +
			"possible whatever you offer: don't number the choices in `question` and don't add a \"something else\" choice. " +
			"Leave `choices` out for an open question: they get the text box alone. Put what they need to decide in `why`. " +
			"Write everything they may want to open as a Markdown link, `[words](https://…)`, in any of the texts: the words " +
			"stay there and the card lists the links to click. " +
			"`to` (person ids) limits who may answer; left out, the session's people may. The answer comes later as a " +
			`message, "${ANSWER_LEAD} {…}": the \`request\`, the \`question\`, and a \`status\`: \`answered\` (\`text\` is ` +
			"the choice picked or what they typed; `choice` is the 1-based number of the choice when it matches one), " +
			"`declined` or `expired`. One question per call.",
		parameters: obj({
			question: str({ min: 1, max: QUESTION_MAX }),
			choices: opt(arr(str({ min: 1, max: CHOICE_MAX }), { min: 1, max: CHOICES_MAX })),
			why: opt(str({ min: 1, max: WHY_MAX })),
			to: opt(arr(PersonId, { min: 1, max: 100 })),
		}),
		structuredOutputSchema: SessionRequestReceipt,
		replay: "safe",
		execute: async ({ question, choices, why, to }, api, context) => {
			const { conversationId } = api;
			const after = (await api.commit((tx) => tx.latestEntryId(conversationId), context)) ?? 0;
			const { read, readLinks, links, copies } = textReader();
			const said = {
				question: read(question),
				...(choices === undefined ? {} : { choices: choices.map(readLinks) }),
			};
			const reason = read(why ?? DEFAULT_WHY);
			const receipt = await raiseAsAgents(
				ChoiceQuestion,
				{
					input: {
						...said,
						...(links.length === 0 ? {} : { links }),
						...(copies.length === 0 ? {} : { copies }),
					},
					why: reason,
					...(to === undefined ? {} : { to }),
				},
				context,
			);
			const asked = { ...said, request: receipt.request, conversation: conversationKey(conversationId), after };
			await withQuestions((questions, ctx) => questions.asked(asked, ctx), context);
			return answered(receipt);
		},
	});
}

/** `souliane__inbox__questions__open`: the session's open questions. */
function openTool() {
	return defineTool({
		name: OPEN_TOOL,
		description:
			"Lists the questions your session asked that are still open, oldest first: `{ questions: [{ request, question, " +
			"choices? }] }`. Use it when you no longer know what is open, for example after a compaction.",
		parameters: obj({}),
		structuredOutputSchema: obj({ questions: arr(OpenQuestion) }),
		replay: "safe",
		execute: async (_args, _api, context) => {
			const open = await withQuestions((questions, ctx) => questions.open({}, ctx), context);
			const questions = open.map(({ request, question, choices }) => ({
				request,
				question,
				...(choices === undefined ? {} : { choices }),
			}));
			return answered({ questions });
		},
	});
}

/** `souliane__inbox__questions__settle`: closes a question a person answered in the chat. */
function settleTool() {
	return defineTool({
		name: SETTLE_TOOL,
		description:
			"Closes one of your session's open questions that the person has plainly answered in the chat, so they need not " +
			`answer its card too. \`request\` from ${ASK_TOOL} or ${OPEN_TOOL}; \`answer\` is what they said, in their words. ` +
			"The card then says it was answered in the chat, with these words. Never on a guess: a message about something " +
			"else leaves the question open. Refused while no person has written here since the question was asked. Answers " +
			"`{ request, status }`: `closed`, or how its card was settled first (`resolved`, `declined`, `expired`), whose " +
			"answer then comes as a message.",
		parameters: obj({ request: RequestKey, answer: AnswerText }),
		structuredOutputSchema: SessionRequestReceipt,
		replay: "safe",
		execute: async ({ request, answer }, api, context) => {
			const open = await withQuestions((questions, ctx) => questions.open({}, ctx), context);
			const question = open.find((each) => each.request === request);
			if (question === undefined) throw notOpenHere(request);
			if (!(await personWroteSince(question.after, api, context)))
				throw forbidden(
					`souliane.inbox: no person has written here since ${request} was asked: it stays open for their answer`,
				);
			const conversation = conversationKey(api.conversationId);
			const receipt = await withQuestions(async (questions, ctx, session) => {
				await questions.settling({ request, text: answer, conversation }, ctx);
				return (await ctx.get(SessionRequestWrites, { session })).withdraw({ request }, ctx);
			}, context);
			return answered(receipt);
		},
	});
}

/** `souliane__inbox__questions__withdraw`: takes back a question nobody has to answer any more. */
function withdrawTool() {
	return defineTool({
		name: WITHDRAW_TOOL,
		description:
			"Takes back one of your session's open questions that became needless: you found the answer yourself, or what it " +
			`was about is gone. \`request\` from ${ASK_TOOL} or ${OPEN_TOOL}; \`why\`: one short sentence for the person, ` +
			`which the closed card shows. For an answer they gave in the chat call ${SETTLE_TOOL}. Answers ` +
			"`{ request, status }`: `closed`, or how its card was settled first (`resolved`, `declined`, `expired`): then the " +
			"person was quicker, and their answer comes as a message.",
		parameters: obj({ request: RequestKey, why: Reason }),
		structuredOutputSchema: SessionRequestReceipt,
		replay: "safe",
		execute: async ({ request, why }, api, context) => {
			const conversation = conversationKey(api.conversationId);
			const receipt = await withQuestions(async (questions, ctx, session) => {
				await questions.takingBack({ request, why, conversation }, ctx);
				return (await ctx.get(SessionRequestWrites, { session })).withdraw({ request }, ctx);
			}, context);
			return answered(receipt);
		},
	});
}

/** Runs `fn` as the session's worker with its open questions on the server, for one call. */
function withQuestions<T>(
	fn: (questions: Reference<typeof SessionQuestions>, ctx: Ctx<PiRoamPrincipal>, session: SessionId) => Promise<T>,
	context: Context,
): Promise<T> {
	return chord(async (ctx) => {
		const worker = ctx.principal;
		if (worker?.kind !== "worker") throw forbidden("souliane.inbox: only a session's agents ask");
		return fn(await ctx.get(SessionQuestions, { session: worker.session }), ctx, worker.session);
	}, context);
}

/** Whether a person's message was placed in the calling conversation after entry `after`. */
function personWroteSince(
	after: number,
	api: Pick<ToolExecutionApi, "commit" | "conversationId">,
	context: Context,
): Promise<boolean> {
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: an entry's id is Durable's number, kept on the server as a plain one
	const minEntryId = (after + 1) as EntryId;
	const query = {
		conversationId: api.conversationId,
		minEntryId,
		order: "descending",
	} as const;
	return api.commit(async (tx) => {
		let page = await tx.scanEntries(query, PAGE);
		while (!page.items.some(saidByPerson)) {
			if (page.next === undefined) return false;
			page = await tx.scanEntries(query, PAGE, page.next);
		}
		return true;
	}, context);
}

/** Whether `entry` is a message a person wrote: any input of theirs but an answer given on another card. */
export function saidByPerson(entry: Pick<EntryRecord, "kind" | "data">): boolean {
	return entry.kind !== InboxAnswer.kind && inputAuthor(entry)?.kind === "person";
}
