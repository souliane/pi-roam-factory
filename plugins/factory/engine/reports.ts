// What a session handed in through its tool, and what it means. The plugin reads it from its store and checks its shape.

import { type Lack, lackOf } from "./pass.ts";
import { tellsAWeakness } from "./privacy.ts";
import type { Groundwork, Item, Look, Run, Verdict } from "./shapes.ts";

/** What each session's tool hands in: the plugin's own shapes are checked against these. */
export type HandedIn = {
	readonly review: {
		readonly verdict: "pass" | "changes";
		readonly summary: string;
		readonly findings: readonly {
			readonly text: string;
			readonly blocking: boolean;
			readonly private?: boolean;
			readonly for_person?: boolean;
			readonly file?: string | null;
			readonly line?: number | null;
		}[];
		readonly asked: Verdict["asked"];
		readonly proof?: readonly { readonly test: string; readonly fails_without: boolean; readonly guards?: string }[];
		readonly no_proof?: string;
		/** `id`: as in the facts it was given. */
		readonly weakened?: readonly { readonly id: number; readonly reason: string }[];
		readonly seen?: readonly (Omit<Look, "before"> & { readonly before?: string })[];
		readonly not_seen?: string;
		readonly browser_tests?: Verdict["browserTests"];
		/** The new text of the pull request, with a pass; `null` or left out: the old one still holds. */
		readonly description?: string | null;
	};
	readonly code:
		| { readonly kind: "nothing to do"; readonly reason: string }
		| ({ readonly kind: "pull request" } & PullWords);
	/** `description`: the new text of the pull request; `null` or left out: the old one still holds. */
	readonly ship: { readonly answers: readonly Reply[]; readonly description?: string | null };
	readonly check: {
		readonly verdict: Groundwork["verdict"];
		readonly why: string;
		readonly instead?: string | null;
		readonly context: readonly { readonly from: string; readonly what: string; readonly url?: string | null }[];
		readonly could_not_read: readonly string[];
	};
};

/** The title and the text of its pull request. */
export type PullWords = { readonly title: string; readonly text: string };

/** A reason instead of a repair. `thread`: the finding it answers; `null`: what a review says in its text. */
export type Reply = { readonly thread: string | null; readonly text: string };

export type Reported<T> = { readonly value: T; readonly fault?: undefined } | { readonly fault: string };

type Reviewed = Pick<Item, "head" | "weakened" | "visible">;

/** The verdict of a review of exactly `head`. `nothingWasRun`: the change is an outsider's, so nobody ran it. */
export function verdictIn(run: Run, about: Reviewed, nothingWasRun: boolean): Reported<Verdict> {
	if (run.task !== "review" || run.ended !== "finished" || run.report === null) return { fault: run.unreadable ?? "" };
	if (run.head === null || run.head !== about.head) return { fault: "The review was about another commit." };
	const { weakened, visible } = about;
	const ids = weakened.map((_, i) => i + 1);
	const change = { nothingWasRun, isVisible: visible.length > 0, weakened: ids, shown: null };
	const lack = lackOf(run.report, change);
	if (lack === null) return { value: verdictOf(run.head, run.report, weakened) };
	const things =
		lack.what === "a reason for a weaker check" ? lack.about.map((id) => weakened[Number(id) - 1] ?? id) : lack.about;
	return { fault: LACKING[lack.what](things) };
}

function verdictOf(head: string, report: HandedIn["review"], weakened: readonly string[]): Verdict {
	return {
		head,
		verdict: report.verdict,
		summary: report.summary,
		findings: report.findings.map(
			({ text, blocking, private: isPrivate, for_person: isForPerson = false, file, line }) => ({
				text,
				blocking,
				isForPerson,
				isPrivate: isPrivate === true || tellsAWeakness(text),
				file: file ?? null,
				line: line ?? null,
			}),
		),
		asked: report.asked,
		proof: (report.proof ?? []).map(({ test, fails_without, guards }) => ({
			test,
			failsWithout: fails_without,
			guards: guards ?? null,
		})),
		noProof: report.no_proof ?? null,
		reasons: weakened.map((_, i) => report.weakened?.find(({ id }) => id === i + 1)?.reason.trim() ?? ""),
		seen: (report.seen ?? []).map(({ before, ...look }) => ({ ...look, before: before ?? null })),
		notSeen: report.not_seen || null,
		browserTests: report.browser_tests ?? [],
	};
}

/** What a coding session handed in; `null`: nothing. */
export function builtIn(run: Run): HandedIn["code"] | null {
	return run.task === "code" && run.ended === "finished" ? run.report : null;
}

export function groundworkIn(run: Run): Reported<Groundwork> {
	if (run.task !== "check" || run.ended !== "finished" || run.report === null) return { fault: run.unreadable ?? "" };
	const { verdict, why, instead, context, could_not_read } = run.report;
	if (verdict === "differently" && !instead) return { fault: "It wants another way and doesn't say which." };
	return {
		value: {
			verdict,
			why,
			instead: instead || null,
			context: context.map(({ from, what, url }) => ({ from, what, url: url ?? null })),
			couldNotRead: could_not_read,
			decision: null,
		},
	};
}

/** What a repair answers instead of a change. */
export function repliesIn(run: Run): readonly Reply[] {
	return run.task === "ship" && run.ended === "finished" && run.report !== null ? run.report.answers : [];
}

const LACKING: Readonly<Record<Lack["what"], (about: Lack["about"]) => string>> = {
	"the end of the change": () => "The review passed it without reading the whole change.",
	"what can't be shown": (about) => `The review passed it though nobody could read these files: ${about.join("; ")}.`,
	"a finding that blocks": () => "The review wants changes and doesn't say which.",
	"the verdict changes": () => "The review passed it though something it found holds it up.",
	"what was asked for": () => "The review passed it without saying what was asked for.",
	"something asked for": (about) => `The review passed it though this isn't done: ${about.join("; ")}.`,
	"a reason for a weaker check": (about) => `The review passed it without a reason for this: ${about.join(" ")}`,
	"what a test holds": (about) => `The review doesn't say what these tests hold: ${about.join("; ")}.`,
	"a finding only a person can settle": (about) =>
		`The review holds it up for what no commit can repair: ${about.join("; ")}.`,
	"a look at the pages": () => "The review passed it without a look at what people see.",
	"a proof": () => "The review passed it without a test that fails without the change.",
};
