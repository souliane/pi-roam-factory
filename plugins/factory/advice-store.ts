// What an agent at work asks before it asks a person: kept, given to another agent or to a person, and what came of it.

import {
	type Context,
	epochNow,
	eq,
	invalid,
	query,
	type SessionId,
	type Tx,
	uuidv7,
} from "@earendil-works/pi-roam/v1";
import { all } from "../shared/all.ts";
import { type AdviceLine, AdviceRows, type Answerer, type AskedFirst, type HandedAdvice, settlesIt } from "./advice.ts";
import { keptAdvice } from "./advice-written.ts";
import { whyAPersonAnswers } from "./engine/advice.ts";
import { askEngine } from "./engine-call.ts";
import { refused } from "./refused.ts";
import { factsOf } from "./session-facts.ts";
import { NONE } from "./store-acts.ts";
import type { Parts } from "./store-parts.ts";
import type { FactoryLine, SessionLine } from "./tables.ts";
import { heldBack } from "./to-post.ts";

/** The members of `FactoryStore` for the questions of agents at work. */
export function adviceMembers(parts: Parts) {
	const { rows, tx, self } = parts;
	return {
		askFirst: ({ session, asked }: { session: SessionId; asked: AskedFirst }, ctx: Context) =>
			askedFirst(parts, session, asked, ctx),
		advise: ({ session, advice }: { session: SessionId; advice: HandedAdvice }, ctx: Context) =>
			advisedBy(parts, session, advice, ctx),
		decided: ({ session }: { session: SessionId }, ctx: Context) =>
			tx(async (own) => {
				const lines = await ofTheSameWork(parts, own, session);
				return lines.map(({ asked, status, advice }) => ({
					asked,
					status,
					...(advice === undefined ? {} : { advice }),
				}));
			}, ctx),
		/** Whether each question of a session was found to be a person's. */
		forAPerson: self.queries(
			rows.advice,
			{ map: ({ status }) => status === "person", reads: ["status"] },
			{
				session: ({ session }: { readonly session: SessionId }) =>
					query(AdviceRows).where((row) => eq(row.session, session)),
			},
		),
	};
}

/** `isPublic`: its repository isn't known to be private. */
type At = { readonly row: SessionLine; readonly factory: FactoryLine; readonly isPublic: boolean };

async function askedFirst(parts: Parts, session: SessionId, asked: AskedFirst, ctx: Context): Promise<Answerer> {
	const { rows, tx, jobs } = parts;
	const at = await tx((own) => atWork(parts, own, session), ctx);
	if (at === undefined) throw refused("reviewOver");
	const touched = await rulesIn(parts, at, ctx);
	const said = [asked.question, ...(asked.choices ?? []), asked.take].join("\n");
	const held = await heldBack(parts, { session, text: said, answers: [] }, ctx);
	return tx(async (own) => {
		const before = await ofTheSameWork(parts, own, session);
		// The same call may come twice, such as after a restart.
		const again = before.find((each) => !each.told && each.asked.question === asked.question);
		if (again !== undefined) return { who: "agent", why: "" };
		const answered = before.filter(({ status }) => status !== "person").length;
		const why = whyAPersonAnswers({ about: asked.about, text: said }, { touched, answered }) ?? hiddenThere(at, held);
		// Else it will stand in the pull request with its answer.
		if (why === null && held !== null) throw inOtherWords("question", held);
		const line = lineOf(at.row, asked, why === null);
		own.put(rows.advice, line);
		if (why !== null) return { who: "person", why };
		own.start(jobs.advise, { id: line.id }, { key: line.id });
		return { who: "agent", why: "" };
	}, ctx);
}

/** Everybody reads the pull request of a public repository, so what stays private is a person's there. */
function hiddenThere({ isPublic }: At, held: string | null): string | null {
	return isPublic && held !== null ? "it holds something that stays private" : null;
}

/** Keeps what `session` answers; `false`: nobody waits for it any more. */
async function advisedBy(parts: Parts, session: SessionId, handed: HandedAdvice, ctx: Context): Promise<boolean> {
	const { rows, tx } = parts;
	const open = async (own: Tx) => (await askedOf(rows, own, session)).find(({ status }) => status === "open");
	const line = await tx(open, ctx);
	if (line === undefined) return false;
	const advice = await keptAdvice(parts, line, handed, ctx);
	// Only what may be taken as it is stands in the pull request. What goes to a person may name what is private.
	const text = [advice.answer, advice.why, advice.place].join("\n");
	const held = settlesIt(advice) ? await heldBack(parts, { session: line.session, text, answers: [] }, ctx) : null;
	if (held !== null) throw inOtherWords("answer", held);
	return tx(async (own) => {
		const now = await open(own);
		if (now === undefined) return false;
		own.update(rows.advice, { id: now.id }, { advice });
		return true;
	}, ctx);
}

/** Refuses what would stand in a pull request, while the one that wrote it can still say it otherwise. */
function inOtherWords(what: "question" | "answer", held: string) {
	return invalid(
		"args",
		`This was not taken, since the ${what} stands in the pull request and holds ${held}. Say it in other words.`,
	);
}

/** A question of the session of `row`. `isOpen`: another agent is to look into it. */
function lineOf({ run, factory, name, branch, session }: SessionLine, asked: AskedFirst, isOpen: boolean): AdviceLine {
	const id = uuidv7();
	const what = { asked, at: epochNow(), adviser: NONE, status: isOpen ? "open" : "person", told: !isOpen } as const;
	return { id, run, factory, name, branch: branch ?? "", session, ...what };
}

/** What `session` does now, and for which factory. */
async function atWork({ rows }: Parts, tx: Tx, session: SessionId): Promise<At | undefined> {
	const row = (await rows.runsOf(tx, session)).find(({ status }) => status === "working");
	const factory = row === undefined ? undefined : await tx.get(rows.factories, { factory: row.factory });
	if (row === undefined || factory === undefined) return undefined;
	const repository = await tx.get(rows.repositories, { factory: row.factory, name: row.name });
	return { row, factory, isPublic: repository?.public !== false };
}

/** Where nobody can look, somebody has to: then it counts as touched. */
async function rulesIn({ reach }: Parts, { row, factory }: At, ctx: Context): Promise<readonly string[]> {
	const base = factsOf(row).base ?? "";
	const seen = await askEngine(reach, factory, (engine, run) => engine.rulesTouched(run, row.folder, base), ctx);
	return seen.kind === "answered" ? seen.answer : ["something that could not be looked at"];
}

/** The questions of the work that `session` does, of its earlier sessions too. */
async function ofTheSameWork({ rows }: Parts, tx: Tx, session: SessionId): Promise<readonly AdviceLine[]> {
	const [run] = await rows.runsOf(tx, session);
	if (run === undefined) return [];
	const its = query(AdviceRows).where((row) => eq(row.factory, run.factory));
	const lines = await all(tx.rows(rows.advice, its));
	return lines.filter(
		({ name, branch, session: by }) =>
			name === run.name && (by === session || (branch !== "" && branch === run.branch)),
	);
}

/** Whether `session` was started to answer a question. */
export async function answers({ rows }: Parts, tx: Tx, session: SessionId): Promise<boolean> {
	return (await askedOf(rows, tx, session)).length > 0;
}

/** The question that `session` was started to answer. */
function askedOf(rows: Parts["rows"], tx: Tx, session: SessionId): Promise<readonly AdviceLine[]> {
	return all(
		tx.rows(
			rows.advice,
			query(AdviceRows).where((row) => eq(row.adviser, session)),
		),
	);
}

/** Whether `session` waits for what another agent says. */
export async function isAdvised({ rows }: Parts, tx: Tx, { session }: Pick<SessionLine, "session">): Promise<boolean> {
	const its = query(AdviceRows).where((row) => eq(row.session, session));
	return (await all(tx.rows(rows.advice, its))).some(({ told }) => !told);
}
