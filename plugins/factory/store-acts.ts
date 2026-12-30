// What more than one of the store's jobs and methods does to its rows, each inside the caller's transaction.

import { epochNow, epochPlus, NO_TIME, type SessionId, type Tx, uuidv7 } from "@earendil-works/pi-roam/v1";
import { none } from "../shared/none.ts";
import { pauseAfter } from "../shared/pause-after.ts";
import type { FactoryId, TicketId } from "./contract.ts";
import { overIn } from "./endings.ts";
import type { ItemLine } from "./item-tables.ts";
import { askerOf } from "./question-keys.ts";
import { newTicketLine } from "./rows.ts";
import type { At, Parts } from "./store-parts.ts";
import {
	isAnswered,
	type LoopLine,
	type QuestionLine,
	type RepositoryLine,
	type SessionLine,
	type TicketLine,
} from "./tables.ts";
import { NO_REQUEST } from "./ticks.ts";
import { ofWork, type Work } from "./whose.ts";

/** No session. */
export const NONE = none<SessionId>();

/** A repository nobody checked yet. */
export const NEW_REPOSITORY = {
	public: null,
	checking: false,
	checkedAt: NO_TIME,
	failure: null,
	warnings: {},
	setupUntil: NO_TIME,
	withoutSetup: false,
	setupCause: "",
	setupFailedAt: NO_TIME,
	setupBase: "",
	setupRepair: none<TicketId>(),
};

/**
 * Lets nothing new start in a factory, for `pause`: its model can't be reached, or no session can be made. No try is used
 * up and nobody is asked. A minute the first time (`times` 1), then twice that. Answers until when.
 */
export function hold({ rows }: Parts, tx: Tx, factory: FactoryId, pause: string, times: number) {
	const until = epochPlus(epochNow(), pauseAfter(times));
	tx.update(rows.factories, { factory }, { pause, pausedUntil: until });
	return until;
}

/** Ends a pause. */
export function goOn({ rows }: Parts, tx: Tx, factory: FactoryId): void {
	tx.update(rows.factories, { factory }, { pause: "", pausedUntil: NO_TIME });
}

/** Why everything stands still while the agents' model gives no answer, which its provider explains as `why`. */
export function unreachable(why: string): string {
	return `The agents' model can't be reached, or its allowance is used up (${why.slice(0, 300)}).`;
}

/** Says on a repository what is to be looked at, under a `mark` of its own, or (`undefined`) no longer. */
export async function sayOn({ rows }: Parts, tx: Tx, { factory, name }: At, mark: string, text: string | undefined) {
	const row = await tx.get(rows.repositories, { factory, name });
	if (row === undefined) return;
	const { [mark]: before, ...others } = row.warnings;
	if (before?.[0]?.text === text) return;
	const warnings = text === undefined ? others : { ...others, [mark]: [{ text }] };
	tx.update(rows.repositories, { factory, name }, { warnings });
}

/** Adds to what a loop said on a repository: it stands until that loop looks again. */
export async function sayAlso({ rows }: Parts, tx: Tx, at: At, loop: string, texts: readonly string[]) {
	const row = await tx.get(rows.repositories, at);
	if (row === undefined) return;
	const before = row.warnings[loop] ?? [];
	const more = texts.filter((text) => !before.some((each) => each.text === text)).map((text) => ({ text }));
	tx.update(rows.repositories, at, { warnings: { ...row.warnings, [loop]: [...before, ...more] } });
}

/** Has `loop` run in one repository as soon as it can: there is something to tell the engine. */
export async function tellSoon({ rows, pulse }: Parts, tx: Tx, at: At, loop: string): Promise<void> {
	const run = await tx.get(rows.loopRuns, { ...at, loop });
	if (run?.wanted === "" || run?.wanted === "soon") tx.update(rows.loopRuns, { ...at, loop }, { wanted: "told" });
	pulse.beat();
}

/** `row` once its work is no longer wanted: one that waits never starts, one that works is stopped. */
export function haltedRow(row: SessionLine): SessionLine {
	return { ...row, status: row.status === "working" || row.status === "halting" ? "halting" : "told" };
}

/** Ends a session whose work is no longer wanted. */
export function halt({ rows }: Parts, tx: Tx, row: SessionLine): void {
	tx.update(rows.sessions, { run: row.run }, { status: haltedRow(row).status });
}

/**
 * Notes since when the work of each of a repository's sessions is over, as its rows will be: it is deleted the days people
 * chose after that. One whose work began again (an issue opened anew) is kept.
 */
export function retire({ rows }: Parts, tx: Tx, sessions: readonly SessionLine[], left: readonly ItemLine[]): void {
	const over = new Set(overIn(sessions, left).map(({ run }) => run));
	for (const row of sessions) {
		const { run } = row;
		if (over.has(run) === (row.over !== NO_TIME)) continue;
		tx.update(rows.sessions, { run }, { over: over.has(run) ? epochNow() : NO_TIME });
	}
}

/** What a question about no agent's work has besides its text. */
export const NOT_ANSWERED = { answer: "", words: "", status: "", session: NONE, request: NO_REQUEST } as const;

/** Asks `row`'s question, on a card of its own. */
export function putQuestion({ rows, jobs }: Parts, tx: Tx, row: QuestionLine): void {
	tx.put(rows.questions, row);
	tx.start(jobs.question, { question: row.question }, { key: row.question });
}

/** Takes a question back: its row now, its card in a job; one without a card yet is seen by its own job. */
export async function takeBack({ rows, jobs }: Parts, tx: Tx, row: QuestionLine): Promise<void> {
	const { question, factory, name, key } = row;
	// The second for a card from before the question itself knew it.
	const request = row.request || ((await tx.get(rows.items, { factory, name, key }))?.request ?? NO_REQUEST);
	const person = askerOf(row) ?? (await tx.get(rows.factories, { factory }))?.person;
	tx.delete(rows.questions, { question });
	if (!isAnswered(row) && request !== NO_REQUEST && person !== undefined)
		tx.start(jobs.withdraw, { request, person }, { key: request });
}

/** A ticket to write, for the repositories `chosen`. */
type NewTicketRow = Pick<TicketLine, "factory" | "title" | "text" | "by"> & {
	readonly chosen: readonly Pick<RepositoryLine, "name" | "repository">[];
	/** What a person wrote on the card that asked for it. */
	readonly wishes?: readonly string[];
};

/** Writes a ticket with a line on the Board in each of its repositories. */
export async function writeTicket(
	parts: Parts,
	tx: Tx,
	{ factory, title, text, by, chosen, wishes = [] }: NewTicketRow,
): Promise<TicketId> {
	const { rows } = parts;
	const now = epochNow();
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: this makes the ticket's id.
	const ticket = uuidv7() as TicketId;
	const repositories = chosen.map(({ repository }) => repository);
	tx.put(rows.tickets, { factory, ticket, title, text, createdAt: now, by, repositories });
	const isOn = (await tx.get(rows.loops, { factory, loop: "code" }))?.on;
	for (const { name, repository } of chosen) {
		tx.put(rows.items, newTicketLine({ factory, name, repository, ticket, title, now, wishes }));
		// Off, it waits: the loop's next run finds it.
		if (isOn) await tellSoon(parts, tx, { factory, name }, "code");
	}
	return ticket;
}

/** Checks a repository's setup once more. */
export function checkAgain({ rows, jobs }: Parts, tx: Tx, { factory, name }: At): void {
	tx.update(rows.repositories, { factory, name }, { checking: true });
	tx.start(jobs.check, { factory, name }, { key: `${factory} ${name}` });
}

/** Reads once more which repositories there are. */
export function findAgain({ rows, jobs }: Parts, tx: Tx, factory: FactoryId): void {
	tx.update(rows.factories, { factory }, { reading: true });
	tx.start(jobs.find, { factory }, { key: factory });
}

/** A repository to put on the list. */
export type Listed = {
	readonly factory: FactoryId;
	readonly repository: string;
	/** Its clone, as `Repositories.folder` has it. */
	readonly folder: string;
	readonly shown: boolean | null;
};

/** Puts a repository on the list, its loops due at once where they are on, and checks its setup once a machine is chosen. */
export function list(
	parts: Parts,
	tx: Tx,
	{ factory, repository, folder, shown }: Listed,
	{ loops, located }: { readonly loops: readonly Pick<LoopLine, "loop" | "on">[]; readonly located: boolean },
): void {
	const name = repository.toLowerCase();
	tx.put(parts.rows.repositories, { ...NEW_REPOSITORY, factory, name, repository, folder, public: shown });
	for (const { loop, on } of loops)
		tx.put(parts.rows.loopRuns, {
			factory,
			name,
			loop,
			repository,
			running: false,
			wanted: "",
			nextRunAt: on ? epochNow() : NO_TIME,
			lastRunAt: NO_TIME,
			failures: 0,
			did: [],
			failure: null,
		});
	if (located) checkAgain(parts, tx, { factory, name });
}

/** Takes a piece of work off the Board, with its history and its pictures. */
export function forgetItem({ rows, jobs }: Parts, tx: Tx, { factory, name, key }: Work): void {
	const work = { factory, name, key };
	tx.delete(rows.items, work);
	tx.deleteWhere(rows.takenSteps, ofWork(work));
	tx.start(jobs.forgetPictures, work, { key: `${factory} ${name} ${key}` });
}

/** Takes a repository off the list, with all that is kept of it. */
export async function unlist(parts: Parts, tx: Tx, at: At): Promise<void> {
	const { rows } = parts;
	for (const row of await rows.questionsAt(tx, at)) await takeBack(parts, tx, row);
	const sessions = await rows.sessionsAt(tx, at);
	for (const row of sessions) if (row.status !== "told") halt(parts, tx, row);
	retire(parts, tx, sessions.map(haltedRow), []);
	for (const { loop } of await rows.loopsOf(tx, at.factory)) tx.delete(rows.loopRuns, { ...at, loop });
	for (const { key } of await rows.itemsAt(tx, at)) forgetItem(parts, tx, { ...at, key });
	tx.delete(rows.repositories, at);
}
