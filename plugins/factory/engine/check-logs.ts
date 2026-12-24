// What failed checks printed, for a repair in a public repository: nobody is signed in to GitHub there, so it can't look.

import { askText } from "./gh.ts";
import type { RunProgram } from "./run.ts";
import { Trouble } from "./trouble.ts";

/** The page of a job of GitHub's own; any other check keeps its log elsewhere. */
const JOB = /\/actions\/runs\/\d+\/job\/(\d+)/;
const WHEN = /^\uFEFF?\d{4}-\d\d-\d\dT[\d:.]+Z /;
const MOST_CHECKS = 5;
const MOST_CHARACTERS = 4_000_000;

/** `redChecks`: each with its page. Of each it holds the log, or why there is none: its repair has to know that. */
export async function logsOf(run: RunProgram, repository: string, redChecks: readonly string[]): Promise<string> {
	const logs: string[] = [];
	for (const [index, check] of redChecks.entries())
		logs.push(`=== ${check}\n${index < MOST_CHECKS ? await logOf(run, repository, check) : "(Left out: too many.)"}`);
	return `${logs.join("\n\n")}\n`;
}

async function logOf(run: RunProgram, repository: string, check: string): Promise<string> {
	const [, job] = JOB.exec(check) ?? [];
	if (job === undefined) return "(No log here: it isn't a job of GitHub's own. Its page says more.)";
	try {
		return readable(await askText(run, `repos/${repository}/actions/jobs/${job}/logs`));
	} catch (error) {
		if (!(error instanceof Trouble)) throw error;
		return `(Its log can't be had: ${error.message})`;
	}
}

/** The whole of it, since the line that matters may stand anywhere: the repair searches it. Of a huge one the end. */
function readable(log: string): string {
	const lines = log.slice(-MOST_CHARACTERS).trimEnd().split(/\r?\n/);
	return lines.map((line) => line.replace(WHEN, "")).join("\n");
}
