// The score card made from the counts: pure functions. A piece of work is a merged pull request together with the issue or
// ticket on the same branch.

import { type EpochMs, epochOf } from "@earendil-works/pi-roam/v1";
import type { Month, Piece, Score } from "./score.ts";
import type { Count, ScoreLine } from "./score-tables.ts";

const MINUTE = 60_000;
const TWO_WEEKS = 14 * 24 * 60 * MINUTE;

/** How many pieces the page lists. */
const LISTED = 30;

type Joined = Count & { readonly key: string; readonly ended: EpochMs };

/** The card at `now`, by the months of the server's clock. */
export function scoreCard(lines: readonly ScoreLine[], now: EpochMs): Score {
	const merged = joined(lines);
	const isBack = cameBackOf(lines, merged);
	const today = new Date(now);
	const of = (month: string) =>
		monthOf(
			month,
			merged.filter((each) => nameOfMonth(new Date(each.ended)) === month),
			isBack,
		);
	return {
		now: of(nameOfMonth(today)),
		before: of(nameOfMonth(new Date(today.getFullYear(), today.getMonth() - 1, 1))),
		pieces: merged.slice(0, LISTED).map(pieceOf),
	};
}

/** The merged work, the newest first: each pull request with what it came from, and work whose pull request nobody saw. */
function joined(lines: readonly ScoreLine[]): Joined[] {
	const pulls = lines.filter(isPull);
	const pulled = new Set(pulls.map(branchOf));
	const origins = new Map(lines.filter((line) => !isPull(line)).map((line) => [branchOf(line), line.count]));
	const alone = lines.filter((line) => !isPull(line) && (line.count.branch === null || !pulled.has(branchOf(line))));
	const whole = pulls.map((line) => ({
		...line,
		count: line.count.branch === null ? line.count : sum(line.count, origins.get(branchOf(line))),
	}));
	return [...whole, ...alone].flatMap(mergedOf).sort((a, b) => b.ended - a.ended);
}

function isPull({ count }: ScoreLine): boolean {
	return count.kind === "pull";
}

/** What a pull request and the work it came from have in common. */
function branchOf({ name, count }: ScoreLine): string {
	return `${name} ${count.branch}`;
}

/** A line of merged work; none for any other. */
function mergedOf({ key, count }: ScoreLine): Joined[] {
	return count.ending === "merged" && count.ended !== null ? [{ ...count, key, ended: count.ended }] : [];
}

/** A pull request's counts with those of the work it came from. */
function sum(pull: Count, origin: Count | undefined): Count {
	if (origin === undefined) return pull;
	return {
		...pull,
		began: epochOf(Math.min(origin.began, pull.began)),
		whole: pull.whole && origin.whole,
		cameBack: pull.cameBack ?? origin.cameBack,
		waited: pull.waited + origin.waited,
		cards: pull.cards + origin.cards,
		tries: pull.tries + origin.tries,
		cost: pull.cost + origin.cost,
		models: { ...origin.models, ...pull.models },
	};
}

/**
 * Whether a piece had to be taken up again within two weeks: it was opened again, reverted by a merged pull request, or
 * the default branch turned red with it as the newest merge.
 */
function cameBackOf(lines: readonly ScoreLine[], merged: readonly Joined[]): (piece: Joined) => boolean {
	const red = lines.filter(({ count }) => count.kind === "main").map(({ count }) => count);
	const broke = new Set(
		red.map(({ repository, began }) => merged.find((each) => each.repository === repository && each.ended <= began)),
	);
	return (piece) => {
		const soon = (at: EpochMs | null) => at !== null && at >= piece.ended && at - piece.ended <= TWO_WEEKS;
		const same = ({ repository }: Count) => repository === piece.repository;
		return (
			soon(piece.cameBack) ||
			merged.some((each) => same(each) && each.title === `Revert "${piece.title}"` && soon(each.ended)) ||
			(broke.has(piece) && red.some((each) => same(each) && soon(each.began)))
		);
	};
}

function monthOf(month: string, pieces: readonly Joined[], isBack: (piece: Joined) => boolean): Month {
	const timed = pieces.filter(({ whole }) => whole);
	const reviewed = timed.filter(({ firstPassed }) => firstPassed !== null);
	const priced = pieces.filter(({ cost }) => cost > 0);
	const total = (figure: (piece: Joined) => number) => pieces.reduce((all, piece) => all + figure(piece), 0);
	return {
		month,
		merged: pieces.length,
		minutes: middle(timed.map(minutesOf)),
		timed: timed.length,
		firstPassed: { hits: reviewed.filter(({ firstPassed }) => firstPassed).length, of: reviewed.length },
		idleRounds: { hits: total(({ idleRounds }) => idleRounds), of: total(({ rounds }) => rounds) },
		cameBack: { hits: pieces.filter(isBack).length, of: pieces.length },
		cost: priced.length === 0 ? null : total(({ cost }) => cost) / priced.length,
		priced: priced.length,
	};
}

function pieceOf(piece: Joined): Piece {
	const { repository, key, number, title, url, ended, whole, waited, tries, rounds, findings, cards, cost } = piece;
	const way = { minutes: minutesOf(piece), waited: Math.round(waited / MINUTE), tries, rounds, findings, cards };
	const steps = Object.entries(piece.models).map(([task, used]) => ({
		task,
		model: used?.model ?? null,
		effort: used?.effort ?? "",
	}));
	return {
		repository,
		key,
		number,
		title,
		url,
		merged: ended,
		way: whole ? way : null,
		cost: cost > 0 ? cost : null,
		steps,
	};
}

function minutesOf({ began, ended }: Joined): number {
	return Math.round((ended - began) / MINUTE);
}

/** The middle one of `figures`; `null` for none. */
function middle(figures: readonly number[]): number | null {
	const sorted = [...figures].sort((a, b) => a - b);
	const half = Math.floor(sorted.length / 2);
	const [low, high] = [sorted[half - 1], sorted[half]];
	if (high === undefined) return null;
	return sorted.length % 2 === 1 || low === undefined ? high : Math.round((low + high) / 2);
}

function nameOfMonth(day: Date): string {
	return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}`;
}
