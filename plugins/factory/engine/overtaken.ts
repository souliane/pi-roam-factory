// A check that failed or was cancelled, and ran again on the same commit, such as after the text of a pull request was put
// right. GitHub's sum counts the first run for ever, though its page lets the pull request be merged. What is green here is
// merged with nobody looking, so a red one is taken back by nothing but a later pass of the very same check.

import type { Answer } from "./answer.ts";

/** One try of a job of GitHub's own. Times in milliseconds; `null`: GitHub doesn't say, or it hasn't come to that. */
type Try = {
	/** The workflow by GitHub's id: a change can bring a second file of the same name, whose job always passes. */
	readonly check: string;
	readonly run: number;
	/** When its run was made. One that is run once more keeps that, so it counts only where nothing else is known. */
	readonly made: number;
	readonly began: number | null;
	readonly ended: number | null;
	/** `null`: it hasn't ended. */
	readonly end: string | null;
};

const PASSED = "SUCCESS";
const CANCELLED = "CANCELLED";
const FAILED = ["FAILURE", "TIMED_OUT", "ACTION_REQUIRED", "STARTUP_FAILURE"];

/**
 * The red ones of `contexts` that no longer speak for their check: a later try passed, still runs, or failed itself and so
 * counts instead. One that was left out or cancelled says nothing about the one before it.
 */
export function overtakenIn(contexts: readonly Answer[]): ReadonlySet<Answer> {
	const tries = contexts.flatMap((context) => {
		const its = tryIn(context);
		return its === null ? [] : [{ context, its }];
	});
	const all = tries.map(({ its }) => its);
	return new Set(tries.filter(({ its }) => isOvertaken(its, all)).map(({ context }) => context));
}

/** `null`: nothing says which run and which workflow it is of, so it is never the same as another one. */
function tryIn(context: Answer): Try | null {
	if (context.at("__typename").text !== "CheckRun") return null;
	const run = context.at("checkSuite").maybe?.at("workflowRun").maybe ?? null;
	if (run === null) return null;
	const time = (at: Answer) => (at.maybe === null ? null : Date.parse(at.text));
	return {
		check: JSON.stringify([run.at("workflow", "databaseId").number, run.at("event").text, context.at("name").text]),
		run: run.at("databaseId").number,
		made: Date.parse(run.at("createdAt").text),
		began: time(context.at("startedAt")),
		ended: time(context.at("completedAt")),
		end: context.at("conclusion").maybe?.text ?? null,
	};
}

function isOvertaken(old: Try, all: readonly Try[]): boolean {
	if (old.end !== CANCELLED && !FAILED.includes(old.end ?? "")) return false;
	const others = all.filter(({ check, run }) => check === old.check && run !== old.run);
	const runs = Map.groupBy(others, ({ run }) => run);
	// Two jobs of one name in a run are both to be heard.
	return [...runs.values()].some((jobs) => jobs.every((job) => isLater(job, old)) && speaksForIt(jobs));
}

function isLater(job: Try, old: Try): boolean {
	// It waits for a machine still.
	if (job.began === null) return job.end === null;
	if (old.end !== CANCELLED) return old.ended !== null && old.ended < job.began;
	// It is often ended a moment after the one that takes its place began, or before it began itself.
	return old.began === null ? old.made < job.made : old.began < job.began;
}

function speaksForIt(jobs: readonly Try[]): boolean {
	const ends = jobs.map(({ end }) => end);
	return ends.every((end) => end === PASSED) || ends.some((end) => end === null || FAILED.includes(end));
}
