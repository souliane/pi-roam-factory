// What a tick's answer does to the store: a pure function from the rows as they are to the rows as they should be, so one
// transaction writes it with the end of the tick, and a tick that ran twice can't do anything twice.

import { epochOf, NO_TIME, type RequestId, type SessionId } from "@earendil-works/pi-roam/v1";
import { none } from "../shared/none.ts";
import type { TicketId } from "./contract.ts";
import { isDone } from "./endings.ts";
import { type Action, DONE, type Item, type TickOutput } from "./engine/shapes.ts";
import type { ItemLine } from "./item-tables.ts";
import { isShippedTask } from "./schedule.ts";
import { stored } from "./stored-values.ts";
import { isAnswered, type QuestionLine, type RepositoryLine, type SessionLine } from "./tables.ts";

/** What a tick was told and may now be forgotten: the sessions that ended and the questions that were answered. */
export type Told = { readonly sessions: readonly string[]; readonly questions: readonly string[] };

/** The rows of one repository that a tick's answer is about. */
export type Before = {
	readonly repository: RepositoryLine;
	readonly loop: string;
	/** Whether a person ran the loop by hand: what it starts then starts, also while the loop is off. */
	readonly byHand: boolean;
	readonly items: readonly ItemLine[];
	/** Those that wait, work or ended without the engine knowing. */
	readonly sessions: readonly SessionLine[];
	readonly questions: readonly QuestionLine[];
};

/** What to write. */
export type After = {
	readonly items: readonly ItemLine[];
	/** Keys of the items that are gone. */
	readonly gone: readonly string[];
	/** A ticket was written while the engine looked: it hasn't heard of that yet. */
	readonly hasNews: boolean;
	readonly starts: readonly SessionLine[];
	readonly asks: readonly QuestionLine[];
	/** Questions to take back. */
	readonly withdrawn: readonly QuestionLine[];
	/** Questions whose card is over, with words on them that the engine hasn't heard of yet. */
	readonly late: readonly QuestionLine[];
	/** Sessions whose work is no longer wanted. */
	readonly halted: readonly SessionLine[];
};

/** Reads `answer` against the rows as they are; `newId` makes an id for each session and question. */
export function applied(before: Before, answer: TickOutput, told: Told, newId: () => string): After {
	const draft = new Draft(before, answer, told, newId);
	// A session there is no instruction for would stand in the way of the next one for its work.
	for (const { key, task } of before.sessions) if (!isShippedTask(task)) draft.take({ type: "stop", key });
	for (const action of answer.actions) draft.take(action);
	// A card that stayed for words has nothing left to hear them about once its work is done.
	for (const { key, state } of answer.items) if (DONE.includes(state)) draft.take({ type: "withdraw", key });
	const kept = new Map(before.items.map((row) => [row.key, row]));
	const tickets = ticketsOf(answer.items);
	const listed = new Set(answer.items.map(({ key }) => key));
	const unlisted = before.items.filter(({ key }) => !listed.has(key));
	const { factory, name, repository } = before.repository;
	return {
		items: answer.items.map((item) => ({
			...keptOf(kept.get(item.key)),
			turn: turnOf(item, before.items),
			factory,
			name,
			key: item.key,
			repository,
			item: stored(item),
			since: epochOf(Date.parse(item.since)),
			ticket: tickets.get(item.key) ?? none(),
			request: draft.isAsked(item.key) ? (kept.get(item.key)?.request ?? NO_REQUEST) : NO_REQUEST,
			waits: waitsOf(draft.sessionOf(item.key), kept.get(item.key)?.waits),
		})),
		// The engine forgets only what is long done.
		gone: unlisted.filter(isDone).map(({ key }) => key),
		hasNews: unlisted.some((row) => !isDone(row)),
		...draft.lists(),
	};
}

type ActionOf<Type extends Action["type"]> = Extract<Action, { readonly type: Type }>;

/** The sessions and questions of one repository while an answer's actions are taken, one after the other. */
class Draft {
	readonly #before: Before;
	readonly #items: readonly Item[];
	readonly #newId: () => string;
	/** What is under way, by the piece of work: at most one session and one question each. */
	readonly #sessions: Map<string, SessionLine>;
	readonly #questions: Map<string, QuestionLine>;
	readonly #starts = new Set<SessionLine>();
	readonly #halted: SessionLine[] = [];
	readonly #asks = new Set<QuestionLine>();
	readonly #withdrawn: QuestionLine[] = [];
	readonly #late: QuestionLine[] = [];

	constructor(before: Before, answer: TickOutput, told: Told, newId: () => string) {
		const { sessions, questions } = before;
		const goesOn = ({ run, status }: SessionLine) => status !== "ended" || !told.sessions.includes(run);
		this.#before = before;
		this.#items = answer.items;
		this.#newId = newId;
		this.#sessions = new Map(sessions.filter(goesOn).map((row) => [row.key, row]));
		const isOpen = ({ question, status }: QuestionLine) => status !== "late" && !told.questions.includes(question);
		this.#questions = new Map(questions.filter(isOpen).map((row) => [row.key, row]));
	}

	isAsked(key: string): boolean {
		return this.#questions.has(key);
	}

	sessionOf(key: string): SessionLine | undefined {
		return this.#sessions.get(key);
	}

	lists(): Pick<After, "starts" | "halted" | "asks" | "withdrawn" | "late"> {
		return {
			starts: [...this.#starts],
			halted: this.#halted,
			asks: [...this.#asks],
			withdrawn: this.#withdrawn,
			late: this.#late,
		};
	}

	take(action: Action): void {
		if (action.type === "start") this.#start(action);
		else if (action.type === "stop") this.#stop(action.key);
		else if (action.type === "ask") this.#ask(action);
		else this.#withdraw(action.key, action.staysForWords);
	}

	#start(action: ActionOf<"start">): void {
		if (this.#sessions.has(action.key)) return;
		const row = newSession(this.#before, action, this.#newId());
		this.#sessions.set(action.key, row);
		this.#starts.add(row);
	}

	#stop(key: string): void {
		const row = this.#sessions.get(key);
		if (row === undefined) return;
		this.#sessions.delete(key);
		// One of this very answer never began.
		if (!this.#starts.delete(row)) this.#halted.push(row);
	}

	#ask(action: ActionOf<"ask">): void {
		const open = this.#questions.get(action.key);
		// The same question is on its card already; another one takes the place of a card that stayed for words.
		if (open?.card === action.card && open.text === action.text) return;
		this.#withdraw(action.key);
		const row = newQuestion(this.#before, action, this.#items, this.#newId());
		this.#questions.set(action.key, row);
		this.#asks.add(row);
	}

	#withdraw(key: string, staysForWords = false): void {
		const row = this.#questions.get(key);
		if (row === undefined || (staysForWords && !isAnswered(row))) return;
		this.#questions.delete(key);
		// One of this very answer was never shown.
		if (this.#asks.delete(row)) return;
		// What a person wrote on it still counts: the next tick tells the engine.
		(row.words !== "" && isAnswered(row) ? this.#late : this.#withdrawn).push(row);
	}
}

function newSession({ repository, byHand }: Before, action: ActionOf<"start">, run: string): SessionLine {
	const { key, task, title, facts, branch, head, folder, env } = action;
	return {
		run,
		factory: repository.factory,
		name: repository.name,
		key,
		task,
		title,
		facts: JSON.stringify(facts ?? {}),
		branch,
		head,
		folder,
		env: JSON.stringify(env),
		status: "waiting",
		byHand,
		session: none(),
		ended: "",
		report: "",
		asking: false,
		retries: 0,
		person: none(),
		workspace: none(),
		machine: none(),
		over: NO_TIME,
		archived: false,
		madeAt: NO_TIME,
	};
}

function newQuestion(
	{ repository, loop, items }: Before,
	{ key, card, text, choices, links, wordsDecide = false }: ActionOf<"ask">,
	now: readonly Item[],
	question: string,
): QuestionLine {
	return {
		question,
		factory: repository.factory,
		name: repository.name,
		repository: repository.repository,
		key,
		loop,
		card,
		title: titleOf(now.find((item) => item.key === key)) ?? repository.repository,
		text,
		choices: stored(choices),
		links: stored(links),
		wordsDecide,
		answer: "",
		words: "",
		status: "",
		request: NO_REQUEST,
		...shownOnCard(items.find((row) => row.key === key)),
	};
}

/** What the engine doesn't know of a piece of work, as it was. */
function keptOf(row: ItemLine | undefined): Pick<ItemLine, "building" | "review" | "busy" | "cost" | "seen"> {
	const { building = none<SessionId>(), review = none<SessionId>(), busy = "", cost = 0 } = row ?? {};
	return { building, review, busy, cost, ...seenOf(row) };
}

/** What a person said about its turn, until it is done; one that is new has that of the work on its branch. */
function turnOf(item: Item, before: readonly ItemLine[]): ItemLine["turn"] {
	if (DONE.includes(item.state)) return "";
	const own = before.find(({ key }) => key === item.key);
	const isBefore = (line: ItemLine) => item.branch !== null && line.item.branch === item.branch;
	return (own ?? before.find(isBefore))?.turn ?? "";
}

/** What a piece of work waits for, from its session. */
function waitsOf(row: SessionLine | undefined, before: ItemLine["waits"] = ""): ItemLine["waits"] {
	// Which of its reasons holds, the next pass says.
	if (row?.status === "waiting") return before === "" || before === "answer" ? "place" : before;
	return row?.asking ? "answer" : "";
}

/** No request: an item's `request` while nothing is asked about it. */
export const NO_REQUEST = none<RequestId>();

/** The key of ticket `ticket`'s work in `repository`, as the engine makes it. */
export function ticketKey(repository: string, ticket: TicketId): string {
	return `${repository}#ticket:${ticket}`;
}

/** The ticket a key names; `undefined`: none. */
export function ticketOf(key: string): TicketId | undefined {
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: only `ticketKey` writes such a key, from a ticket.
	return /#ticket:(.+)$/.exec(key)?.[1] as TicketId | undefined;
}

/** Each item's ticket: its own, or that of the ticket's work on the same branch (its pull request). */
function ticketsOf(items: readonly Item[]): Map<string, TicketId> {
	const branches = new Map<string, TicketId>();
	for (const { key, branch } of items) {
		const ticket = ticketOf(key);
		if (ticket !== undefined && branch !== null) branches.set(branch, ticket);
	}
	const tickets = new Map<string, TicketId>();
	for (const { key, branch } of items) {
		const ticket = ticketOf(key) ?? (branch === null ? undefined : branches.get(branch));
		if (ticket !== undefined) tickets.set(key, ticket);
	}
	return tickets;
}

function titleOf(item: Item | undefined): string | undefined {
	if (item === undefined) return undefined;
	return item.number === null ? item.title : `#${item.number} ${item.title}`;
}

/** What a card shows of the change it is about: who built it, and its pictures. */
function shownOnCard(row: ItemLine | undefined): Pick<QuestionLine, "session" | "seen"> {
	return { session: row?.building ?? none(), ...seenOf(row) };
}

/** The pictures kept of a piece of work; nothing without any. */
function seenOf(row: ItemLine | undefined): Pick<ItemLine, "seen"> {
	return row?.seen === undefined ? {} : { seen: row.seen };
}
