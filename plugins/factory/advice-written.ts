// What is kept of another agent's answer and of a second look, and what in them the program finds for itself: the words
// that a written text is said to hold. Only a person's texts count, and the rules as they stand on the target branch.

import { type Context, invalid, type Static, type Tx } from "@earendil-works/pi-roam/v1";
import { OPENED_BY_A_LOOP } from "../loops/contract.ts";
import type { Advice, AdviceLine, HandedAdvice } from "./advice.ts";
import { isWrittenIn, mayBeTaken } from "./engine/advice.ts";
import { visibleText } from "./engine/marks.ts";
import { TESTS_GONE } from "./engine/weakened.ts";
import { askEngine } from "./engine-call.ts";
import type { KeptSecond, SecondReport } from "./reports.ts";
import { type Facts, factsOf } from "./session-facts.ts";
import type { Parts } from "./store-parts.ts";
import type { FactoryLine, SessionLine } from "./tables.ts";
import { ticketOf } from "./ticks.ts";

const NOT_WRITTEN = "It wasn't found written down, and what the code does today is no rule.";
const WORDS_MISSING = "This was not taken: hand in what the text says in `words`, and where it stands in `where`.";
const WHERE_QUOTABLE = /<!-- where the task can be quoted -->\n(.*?)<!-- end -->\n/gs;

type Ticket = { readonly title: string; readonly text: string };
type Work = { readonly run: SessionLine; readonly factory: FactoryLine; readonly ticket: Ticket | null };
type Quoted = { readonly words: string; readonly where: string };
type Written = { readonly ticket: Ticket | null; readonly facts: Facts; readonly rules?: readonly string[] };

/** What is kept of what `line`'s other agent handed in. */
export async function keptAdvice(parts: Parts, line: AdviceLine, handed: HandedAdvice, ctx: Context): Promise<Advice> {
	const { settled_by: by, words, where, ...said } = handed;
	const quoted = by === "a written text says it" ? quotedIn(words, where) : null;
	const place = quoted === null ? null : await advisedPlace(parts, line, quoted, ctx);
	const isTaken = mayBeTaken(line.asked.about, by, place !== null);
	return {
		...said,
		why: isTaken || by === "only a person can" ? said.why : NOT_WRITTEN,
		place: place ?? said.place,
		only_how_it_is_built: isTaken,
	};
}

/** What is kept of a second look: a quote of the task settles tests that are gone, and the summary ends with each. */
export function keptSecond(
	work: Pick<SessionLine, "facts">,
	{ checks = [], summary, ...said }: Static<typeof SecondReport>,
): Static<typeof KeptSecond> {
	const { weakened = [], ticket = null, issues = [] } = factsOf(work);
	const firsts = checks.filter((each) => each === checks.find(({ id }) => id === each.id));
	let told = summary;
	const kept = firsts.map(({ words, where = "", ...check }) => {
		if (!words || check.less) return check;
		const what = weakened.find(({ id }) => id === check.id)?.what ?? "";
		const isOfTests = isOfTestsGone(what);
		const place = isOfTests ? placeOf({ words, where: where.trim() }, { ticket, facts: { issues } }) : null;
		const doubt = isOfTests ? "The task doesn't say so." : "A task's words settle tests alone.";
		if (place === null) return { ...check, less: true, why: `${doubt} ${check.why}` };
		told += `\n\nNo longer tested, since the task takes it away: ${what.slice(0, -1)}: ${place}`;
		return check;
	});
	return { ...said, summary: told, checks: kept };
}

/** `instruction` without marks. What stands between two is only for tests that are gone, with a text to quote. */
export function forItsTask(instruction: string, work: Pick<SessionLine, "facts">): string {
	const { weakened = [], ticket, issues = [] } = factsOf(work);
	const hasText = Boolean(ticket) || issueWordsIn({ issues }).length > 0;
	const isAsked = hasText && weakened.some(({ what }) => isOfTestsGone(what));
	return instruction.replace(WHERE_QUOTABLE, isAsked ? "$1" : "");
}

function isOfTestsGone(what: string): boolean {
	return TESTS_GONE.some((kind) => kind.test(what));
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

async function advisedPlace(parts: Parts, line: AdviceLine, { words, where }: Quoted, ctx: Context) {
	const work = await workOf(parts, line, ctx);
	if (work === undefined) return null;
	const name = where.trim().replace(/^`|`$/g, "").replace(/^\.\//, "");
	const rules = /^(the )?(issue|ticket)$/i.test(name) ? [] : await ruleTexts(parts, work, name, ctx);
	return placeOf({ words, where: name }, { ticket: work.ticket, facts: factsOf(work.run), rules });
}

/** Where the words stand, as GitHub may be told; `null`: not where they are said to. */
function placeOf({ words, where: name }: Quoted, { ticket, facts, rules = [] }: Written): string | null {
	if (/^(the )?ticket$/i.test(name)) {
		const texts = ticket === null ? [] : [ticket.title, ticket.text];
		// Its words are private: the pull request gets none of them.
		return isWrittenIn(words, texts) ? "the ticket says so" : null;
	}
	const isIssue = /^(the )?issue$/i.test(name);
	if (!isWrittenIn(words, isIssue ? issueWordsIn(facts) : rules)) return null;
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
 * The titles and texts of its issues that may be quoted: none without a body, by a loop or without write access. A pull
 * request's own are an agent's, and without a number the work is for a ticket or for a red default branch.
 */
function issueWordsIn(facts: Facts): readonly string[] {
	const issues = facts.issues ?? (typeof facts.number === "number" ? [facts] : []);
	return issues.flatMap(({ title = "", body = "", outsider }: Pick<Facts, "title" | "body" | "outsider">) =>
		outsider === true || !body.trim() || body.replace(/\s+/g, " ").includes(OPENED_BY_A_LOOP) ? [] : [title, body],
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
