// A check that was cancelled says nothing about the change: a full machine or a time limit ended it. So GitHub runs it once
// more before anybody repairs. How often a run was tried GitHub counts itself, so nothing of it is kept here.

import { askRest, tellRest } from "./gh.ts";
import type { RunProgram } from "./run.ts";
import type { Seen, TickInput } from "./shapes.ts";
import type { Pull } from "./things.ts";
import { Trouble } from "./trouble.ts";

/** What GitHub says once it was asked, and what to say of it in the log. */
type TriedAgain = { readonly seen: Seen; readonly log: readonly string[] };

/** Only for pull requests the factory repairs, and only where nothing but cancelled checks is red. */
export async function runCancelledAgain(run: RunProgram, given: TickInput, seen: Seen): Promise<TriedAgain> {
	if (given.loop !== "ship" || !given.loopIsOn) return { seen, log: [] };
	const waiting = new Map<number, Pull>();
	const log: string[] = [];
	for (const pull of seen.pulls.filter(mayRunAgain)) {
		const now = await askedFor(run, seen.repository.name, pull.cancelledRuns);
		if (now === "tried before") continue;
		const runningChecks = [...pull.runningChecks, ...pull.redChecks];
		// GitHub's sum still says they failed, and may say so again when they are done.
		waiting.set(pull.number, {
			...pull,
			checks: "running",
			redChecks: [],
			runningChecks,
			cancelledRuns: [],
			endsUnseen: true,
		});
		if (now === "asked") log.push(`#${pull.number}: its checks were cancelled, so they run once more.`);
	}
	const asItIs = <T extends Seen["things"][number]>(thing: T): T | Pull =>
		(thing.kind === "pull" ? waiting.get(thing.number) : undefined) ?? thing;
	return { seen: { ...seen, pulls: seen.pulls.map(asItIs), things: seen.things.map(asItIs) }, log };
}

function mayRunAgain({ ours, draft, leftAlone, cancelledRuns }: Pull): boolean {
	return ours && !draft && leftAlone === null && cancelledRuns.length > 0;
}

/** `tried before`: one of them was cancelled for the second time, or GitHub takes no wish of ours. */
async function askedFor(
	run: RunProgram,
	repository: string,
	runs: readonly number[],
): Promise<"asked" | "running" | "tried before"> {
	const tries = await unlessRefused(triesOf(run, repository, runs));
	if (tries === null || [...tries.values()].some((count) => count > 1)) return "tried before";
	if (tries.size === 0) return "running";
	let isAsked = false;
	for (const path of tries.keys())
		if ((await unlessRefused(tellRest(run, `${path}/rerun-failed-jobs`))) !== null) isAsked = true;
	// While one of them runs, nobody repairs.
	return isAsked ? "asked" : "tried before";
}

/** By its path, how often each run was tried that has ended. */
async function triesOf(
	run: RunProgram,
	repository: string,
	runs: readonly number[],
): Promise<ReadonlyMap<string, number>> {
	const tries = new Map<string, number>();
	for (const id of runs) {
		const path = `repos/${repository}/actions/runs/${id}`;
		const about = await askRest(run, path);
		if (about.at("status").text === "completed") tries.set(path, about.at("run_attempt").number);
	}
	return tries;
}

/** `null`: GitHub refused it for good. */
async function unlessRefused<T>(wish: Promise<T>): Promise<T | null> {
	try {
		return await wish;
	} catch (error) {
		if (error instanceof Trouble && !error.retry) return null;
		throw error;
	}
}
