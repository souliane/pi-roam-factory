// The question an agent at work asks before it asks a person, and what another agent says to it. Each is a thing the factory
// puts into the session it starts, as the reports are (`reports.ts`).

import {
	arr,
	bool,
	type ColumnsOf,
	EpochMs,
	editor,
	json,
	method,
	nul,
	obj,
	oneOf,
	opt,
	type RowOf,
	SessionId,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { FactoryId } from "./contract.ts";
import { ABOUT, SETTLED_BY } from "./engine/advice.ts";
import { messages } from "./messages.ts";
import { factoryPlugin } from "./plugin.ts";

/** What an agent at work wants to know. */
export const AskedFirst = obj({
	question: str({ min: 1, max: 2000 }),
	choices: opt(arr(str({ min: 1, max: 300 }), { min: 1, max: 8 })),
	/** The one it would take, and why. */
	take: str({ min: 1, max: 1000 }),
	about: oneOf(...ABOUT),
});
export type AskedFirst = Static<typeof AskedFirst>;

/** Who answers it. `why`: that it is for a person; else empty. */
export const Answerer = obj({ who: oneOf("agent", "person"), why: str() });
export type Answerer = Static<typeof Answerer>;

/** In a session at work: asks another agent first. `mayAsk`: one of its questions is for a person. */
export const QuestionKind = factoryPlugin.thing("question", {
	version: 1,
	input: obj({}),
	state: { mayAsk: bool() },
	methods: { ask: method(AskedFirst, Answerer) },
	ticks: {
		report: { label: messages.message("tickReport"), for: "agents", gives: ["ask", "mayAsk"], atLeast: editor },
	},
});

const SAID = {
	/** What to do, in one or two sentences. */
	answer: str({ min: 1, max: 2000 }),
	why: str({ min: 1, max: 2000 }),
	/** The file, the line of a document or the words of the task that show it. */
	place: str({ min: 1, max: 500 }),
};
/** The question in one plain sentence, where a person has to answer it. */
const FOR_PERSON = opt(union([str({ min: 1, max: 1000 }), nul()]));

/** What the other agent said, as it is kept. */
export const Advice = obj({
	...SAID,
	/** Whether it may be taken as it is: how it is built by its word, what a text says once its words were found. */
	only_how_it_is_built: bool(),
	for_person: FOR_PERSON,
});
export type Advice = Static<typeof Advice>;

/** What the other agent hands in: the server makes what is kept of it (`advice-written.ts`). */
export const HandedAdvice = obj({
	...SAID,
	settled_by: oneOf(...SETTLED_BY),
	/** What a written text says, as it stands there. */
	words: opt(union([str({ min: 1, max: 400 }), nul()])),
	/** Where it stands: “the issue”, “the ticket” or a file. */
	where: opt(union([str({ min: 1, max: 80 }), nul()])),
	for_person: FOR_PERSON,
});
export type HandedAdvice = Static<typeof HandedAdvice>;

/** In the session that was started to answer: hands the answer in. */
export const AdviceKind = factoryPlugin.thing("advice", {
	version: 2,
	input: obj({}),
	methods: { handIn: method(HandedAdvice) },
	ticks: { report: { label: messages.message("tickReport"), for: "agents", gives: ["handIn"], atLeast: editor } },
});

/** The questions of agents at work, until the session that asked is gone. */
export const AdviceRows = factoryPlugin.table("advice", {
	version: 1,
	columns: {
		id: str(),
		run: str(),
		factory: FactoryId,
		name: str(),
		/** The branch of its work: an issue and its pull request are one thing. */
		branch: str(),
		/** The session that asked. */
		session: SessionId,
		at: EpochMs,
		asked: json(AskedFirst, { version: 1 }),
		/** The session that answers; `""`: not made yet. */
		adviser: SessionId,
		/** `open`: nobody has answered; `answered`: another agent has; `person`: it is for a person. */
		status: str<"open" | "answered" | "person">(),
		/** Whether the one that asked has heard what came of it: until then it waits. */
		told: bool(),
		/** What the other agent handed in (left out: nothing). */
		advice: opt(json(Advice, { version: 1 })),
	},
	key: ["id"],
	indexes: { by_session: ["session", "id"], by_adviser: ["adviser", "id"], by_factory: ["factory", "id"] },
});
export type AdviceLine = RowOf<ColumnsOf<typeof AdviceRows>>;

/** What became of a question. */
export const Decided = obj({ asked: AskedFirst, status: oneOf("open", "answered", "person"), advice: opt(Advice) });
export type Decided = Static<typeof Decided>;

/** Whether an answer may be taken as it is: whoever gave it has to say so itself, and in doubt it is for a person. */
export function settlesIt(advice: Advice | undefined): advice is Advice {
	return advice?.only_how_it_is_built === true && (advice.for_person ?? null) === null;
}

const HEADING = "## Decided on the way";
const SECTION = /\n*## Decided on the way\n[\s\S]*?(?=\n## |$)/;

/** What another agent decided, as a line of a pull request's text; `null`: it decided nothing. */
export function decisionIn({ status, asked, advice }: Decided): string | null {
	if (status !== "answered" || advice === undefined) return null;
	const { answer, why, place } = advice;
	return `- ${oneLine(asked.question)} **${oneLine(answer)}** ${oneLine(why)} (${oneLine(place)})`;
}

/** `text` with what another agent decided for this work, so that its review judges that and a person can see it. */
export function withDecisions(text: string, lines: readonly string[]): string {
	if (lines.length === 0) return text;
	const intro = "Another agent answered these questions, and no person was asked:";
	return `${text.replace(SECTION, "").trimEnd()}\n\n${HEADING}\n\n${intro}\n\n${lines.join("\n")}`;
}

function oneLine(text: string): string {
	return text.replace(/\s+/g, " ").trim();
}
