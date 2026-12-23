// What one tick adds to the counts of a repository's work: a pure function from the rows before and after it. It counts
// on the way, since tries and rounds begin again from zero and nobody can read them off a finished item.

import { checkValue, type EpochMs } from "@earendil-works/pi-roam/v1";
import { isDone } from "./endings.ts";
import { CARDS } from "./engine/flow.ts";
import { ReviewReport } from "./reports.ts";
import type { Count, ScoreLine } from "./score-tables.ts";
import type { ItemLine, SessionLine } from "./tables.ts";
import type { After, Before, Told } from "./ticks.ts";

/** A tick's end: the rows before it, what it writes, and what it was told. */
export type Ticked = {
	readonly before: Pick<Before, "items" | "sessions">;
	readonly after: Pick<After, "items" | "gone" | "asks">;
	readonly told: Told;
	readonly now: EpochMs;
};

const DAY = 86_400_000;

/** How long counts are kept: this month and the whole of the one before, with two weeks to see what comes back. */
const KEPT_MS = 100 * DAY;

/** Whether nobody looks at a line any more. */
export function isForgotten({ count: { began, ended } }: ScoreLine, now: EpochMs): boolean {
	return Math.max(began, ended ?? 0) + KEPT_MS < now;
}

/** The lines that change by a tick, from the repository's `lines` as they are. */
export function counted(lines: readonly ScoreLine[], ticked: Ticked): ScoreLine[] {
	const known = new Map(lines.map((line) => [line.key, line]));
	const old = new Map(ticked.before.items.map((row) => [row.key, row]));
	return [
		...ticked.after.items.flatMap((row) => countedRow(known.get(row.key), row, old.get(row.key), ticked)),
		...ticked.after.gone.flatMap((key) => gone(known.get(key), ticked.now)),
	];
}

/** The line of one piece of work, when it changes. */
function countedRow(
	line: ScoreLine | undefined,
	row: ItemLine,
	was: ItemLine | undefined,
	ticked: Ticked,
): ScoreLine[] {
	// It was over before anybody counted.
	if (line === undefined && isDone(row) && (was === undefined || isDone(was))) return [];
	const count = next(line?.count ?? first(row, was, ticked.now), row, was, ticked);
	return line !== undefined && isSame(count, line.count)
		? []
		: [{ factory: row.factory, name: row.name, key: row.key, count }];
}

/** Whether no field changed. A tick never touches the models, so they are the same object. */
function isSame(count: Count, before: Count): boolean {
	const old = new Map<string, unknown>(Object.entries(before));
	return Object.entries(count).every(([field, value]) => value === old.get(field));
}

/** The line of work that is no longer listed, unless it had ended. */
function gone(line: ScoreLine | undefined, now: EpochMs): ScoreLine[] {
	if (line === undefined || line.count.ended !== null) return [];
	return [{ ...line, count: { ...paused(line.count, now), ending: "closed", ended: now } }];
}

/** The counts of work seen for the first time, `was` its row if there was one before. */
function first({ item, repository }: ItemLine, was: ItemLine | undefined, now: EpochMs): Count {
	const fresh = was === undefined || (was.item.state === "found" && was.building === "" && was.review === "");
	return {
		repository,
		kind: item.kind,
		number: item.number,
		title: item.title,
		url: item.url,
		branch: item.branch,
		began: was?.since ?? now,
		whole: fresh,
		ending: "",
		ended: null,
		cameBack: null,
		waitingSince: null,
		waited: 0,
		cards: 0,
		tries: 0,
		rounds: 0,
		idleRounds: 0,
		reviews: 0,
		findings: 0,
		firstPassed: null,
		cost: 0,
		models: {},
	};
}

function next(count: Count, row: ItemLine, was: ItemLine | undefined, ticked: Ticked): Count {
	const { item } = row;
	const rounds = rise(was?.item.rounds, item.rounds);
	const isIdle = was?.item.state === "fixing" && was.item.head === item.head;
	return {
		...paused(count, ticked.now),
		number: item.number,
		title: item.title,
		url: item.url,
		branch: item.branch,
		...endOf(count, row, ticked.now),
		waitingSince: waitsForAPerson(row) ? ticked.now : null,
		cards: count.cards + ticked.after.asks.filter(({ key }) => key === row.key).length,
		tries: count.tries + rise(was?.item.tries, item.tries),
		rounds: count.rounds + rounds,
		idleRounds: count.idleRounds + (isIdle ? rounds : 0),
		...reviewed(count, reviewsOf(row.key, ticked)),
		cost: Math.max(count.cost, row.cost),
	};
}

/** `count` with the time it has waited until `now` added up. */
function paused(count: Count, now: EpochMs): Count {
	const { waitingSince, waited } = count;
	return waitingSince === null ? count : { ...count, waitingSince: null, waited: waited + now - waitingSince };
}

function waitsForAPerson({ item, waits }: ItemLine): boolean {
	return CARDS[item.state] !== undefined || waits === "answer";
}

function endOf(count: Count, row: ItemLine, now: EpochMs): Pick<Count, "ending" | "ended" | "cameBack"> {
	const { ending, ended, cameBack } = count;
	const { state } = row.item;
	if (state === "merged" || state === "closed" || state === "declined")
		return { ending: state, ended: state === ending ? ended : row.since, cameBack };
	return { ending: "", ended: null, cameBack: ending === "merged" ? (cameBack ?? now) : cameBack };
}

/** How much a counter went up: it also starts again from zero. */
function rise(from: number | undefined, to: number): number {
	return Math.max(0, to - (from ?? 0));
}

type Reviewed = Pick<Count, "reviews" | "findings" | "firstPassed">;

function reviewed({ reviews, findings, firstPassed }: Reviewed, reports: readonly Report[]): Reviewed {
	return {
		reviews: reviews + reports.length,
		findings: reports.reduce((sum, report) => sum + report.findings, findings),
		firstPassed: firstPassed ?? reports[0]?.passed ?? null,
	};
}

type Report = { readonly passed: boolean; readonly findings: number };

/** What the reviews of `key` said that this tick heard of. */
function reviewsOf(key: string, { before, told }: Ticked): Report[] {
	return before.sessions
		.filter((row) => row.key === key && row.task === "review" && told.sessions.includes(row.run))
		.flatMap(reportOf);
}

/** A review's report; none when it handed in nothing. */
function reportOf({ report }: SessionLine): Report[] {
	const said: unknown = report === "" ? undefined : JSON.parse(report);
	return isReview(said) ? [{ passed: said.verdict === "pass", findings: said.findings.length }] : [];
}

function isReview(said: unknown): said is ReviewReport {
	return checkValue(ReviewReport, said) === undefined;
}
