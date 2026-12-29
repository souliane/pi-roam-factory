// What is kept of another agent's answer, and what in it the program finds for itself: the words that a written text is
// said to hold. Only a person's texts count, and the rules as they stand on the branch the work goes to.

import { type Context, invalid, type Tx } from "@earendil-works/pi-roam/v1";
import { OPENED_BY_A_LOOP } from "../loops/contract.ts";
import type { Advice, AdviceLine, HandedAdvice } from "./advice.ts";
import { isWrittenIn, mayBeTaken } from "./engine/advice.ts";
import { visibleText } from "./engine/marks.ts";
import { askEngine } from "./engine-call.ts";
import { factsOf } from "./session-facts.ts";
import type { Parts } from "./store-parts.ts";
import type { FactoryLine, SessionLine } from "./tables.ts";
import { ticketOf } from "./ticks.ts";

const NOT_WRITTEN = "It wasn't found written down, and what the code does today is no rule.";
const WORDS_MISSING = "This was not taken: hand in what the text says in `words`, and where it stands in `where`.";

type Ticket = { readonly title: string; readonly text: string };
type Work = { readonly run: SessionLine; readonly factory: FactoryLine; readonly ticket: Ticket | null };
type Quoted = { readonly words: string; readonly where: string };

/** What is kept of what `line`'s other agent handed in. */
export async function keptAdvice(parts: Parts, line: AdviceLine, handed: HandedAdvice, ctx: Context): Promise<Advice> {
	const { settled_by: by, words, where, ...said } = handed;
	const quoted = by === "a written text says it" ? quotedIn(words, where) : null;
	const place = quoted === null ? null : await placeOf(parts, line, quoted, ctx);
	const isTaken = mayBeTaken(line.asked.about, by, place !== null);
	return {
		...said,
		why: isTaken || by === "only a person can" ? said.why : NOT_WRITTEN,
		place: place ?? said.place,
		only_how_it_is_built: isTaken,
	};
}

function quotedIn(words: HandedAdvice["words"], where: HandedAdvice["where"]): Quoted {
	if (!(words && where)) throw invalid("args", WORDS_MISSING);
	return { words, where };
}

/** The ticket of a piece of work; `null`: none. A repair has it among its facts, a build by its key. */
export async function ticketTextOf(rows: Parts["rows"], tx: Tx, run: SessionLine): Promise<Ticket | null> {
	const { ticket } = factsOf(run);
	if (ticket) return ticket;
	const id = ticketOf(run.key);
	const row = id === undefined ? undefined : await tx.get(rows.tickets, { factory: run.factory, ticket: id });
	return row === undefined ? null : { title: row.title, text: row.text };
}

/** Where the words stand, as the pull request may say it; `null`: not where they are said to. */
async function placeOf(parts: Parts, line: AdviceLine, { words, where }: Quoted, ctx: Context): Promise<string | null> {
	const work = await workOf(parts, line, ctx);
	if (work === undefined) return null;
	const name = where.trim().replace(/^`|`$/g, "").replace(/^\.\//, "");
	if (/^(the )?ticket$/i.test(name)) {
		const texts = work.ticket === null ? [] : [work.ticket.title, work.ticket.text];
		// Its words are private: the pull request gets none of them.
		return isWrittenIn(words, texts) ? "the ticket says so" : null;
	}
	const isIssue = /^(the )?issue$/i.test(name);
	const texts = isIssue ? issueWordsIn(work.run) : await ruleTexts(parts, work, name, ctx);
	if (!isWrittenIn(words, texts)) return null;
	// What nobody sees wasn't looked for, so it gets no further either.
	const shown = visibleText(words).replace(/\s+/g, " ").trim();
	return `“${shown}” in ${isIssue ? "the issue" : name}`;
}

function workOf({ rows, tx }: Parts, line: AdviceLine, ctx: Context): Promise<Work | undefined> {
	return tx(async (own) => {
		const run = await own.get(rows.sessions, { run: line.run });
		const factory = await own.get(rows.factories, { factory: line.factory });
		if (run === undefined || factory === undefined) return undefined;
		return { run, factory, ticket: await ticketTextOf(rows, own, run) };
	}, ctx);
}

/**
 * The titles and texts of its issues that are a person's word: none that a loop opened. The title and the text of a pull
 * request are an agent's, and without a number the work is for a ticket or for a red default branch.
 */
function issueWordsIn(run: SessionLine): readonly string[] {
	const facts = factsOf(run);
	const issues = facts.issues ?? (typeof facts.number === "number" ? [facts] : []);
	return issues.flatMap(({ title = "", body = "" }) =>
		body.replace(/\s+/g, " ").includes(OPENED_BY_A_LOOP) ? [] : [title, body],
	);
}

/** The text of a rule file on the branch the work goes to; none where it is no rule, or can't be read there. */
async function ruleTexts({ reach }: Parts, { run, factory }: Work, file: string, ctx: Context) {
	const base = factsOf(run).base ?? "";
	const read = await askEngine(
		reach,
		factory,
		(engine, program) => engine.ruleText(program, run.folder, base, file),
		ctx,
	);
	return read.kind === "answered" && read.answer !== null ? [read.answer] : [];
}
