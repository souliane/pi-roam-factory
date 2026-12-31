// `npm audit`, which lets the holes of `accepted-holes.ts` pass for a few days (`npm run packages`). A version that mends
// a hole is taken only once it is a week old, and until then nothing could be merged. All else is red, at every severity,
// save for a hole that a pull request can't have brought: it is named, and `main` turns red for it.

import { spawnSync } from "node:child_process";
import { ACCEPTED, type Accepted } from "./accepted-holes.ts";
import { ROOT } from "./repository.ts";

/** How many days ahead an entry's day may be. */
const MOST_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;
/** What says which packages are here, and which of their holes may pass. */
const JUDGED_BY = ["package-lock.json", "scripts/quality/accepted-holes.ts"];

type Advisory = { readonly name: string; readonly url: string };
type Report = {
	readonly auditReportVersion?: number;
	readonly vulnerabilities?: Readonly<Record<string, { readonly via: readonly (string | Advisory)[] }>>;
};

/** Each advisory in the answer of `npm audit --json`, once. A text in `via` names a package that only uses one. */
function advisoriesIn(answer: string): readonly Advisory[] {
	const report: Report = answer.startsWith("{") ? JSON.parse(answer) : {};
	if (report.auditReportVersion !== 2 || !report.vulnerabilities)
		throw new Error(`npm audit gave no answer that can be read: ${answer}`);
	const all = Object.values(report.vulnerabilities).flatMap(({ via }) =>
		via.filter((each) => typeof each !== "string"),
	);
	return [...new Map(all.map((each) => [`${each.name} ${each.url}`, each])).values()];
}

/** An entry means one advisory in one package: the same number may be said of another one. */
const isFor = (entry: Accepted, { name, url }: Advisory) =>
	entry.package === name && url.endsWith(`/${entry.advisory}`);

/** `false` only where git says that a pull request leaves `JUDGED_BY` as its base has it: then it brought no hole. */
function canBringHoles({ GITHUB_EVENT_NAME, BASE }: NodeJS.ProcessEnv): boolean {
	if (GITHUB_EVENT_NAME !== "pull_request" || !BASE) return true;
	// `git diff` would compare plain files where it finds no repository.
	const args = ["diff-tree", "-r", "--quiet", BASE, "HEAD", "--", ...JUDGED_BY];
	return spawnSync("git", args, { cwd: ROOT, stdio: ["ignore", "ignore", "inherit"] }).status !== 0;
}

/** `red`: why the run fails; `said`: what is only said, each hole too where the change can have brought none. */
export function judged(answer: string, accepted: readonly Accepted[], now: number, canBring = true) {
	const found = advisoriesIn(answer);
	const today = Date.parse(new Date(now).toISOString().slice(0, 10));
	const red: string[] = [];
	const said: string[] = [];
	/** Where it is told that a hole is there and may not be. */
	const holes = canBring ? red : said;
	const unlisted = found.filter((each) => !accepted.some((entry) => isFor(entry, each)));
	holes.push(...unlisted.map(({ name, url }) => `${url.split("/").at(-1)} in ${name} isn't accepted: ${url}`));
	for (const entry of accepted) {
		const what = `${entry.advisory} in ${entry.package}`;
		const days = (Date.parse(entry.until) - today) / DAY_MS;
		const met = found.find((each) => isFor(entry, each));
		if (days > MOST_DAYS) red.push(`${what}: ${entry.until} is more than ${MOST_DAYS} days ahead.`);
		else if (!met) said.push(`${what} is no longer needed: take it out of scripts/quality/accepted-holes.ts.`);
		// A day that is none gives no number, and is red like one that is over.
		else if (days >= 0) said.push(`${what} is accepted until ${entry.until}: ${entry.why}`);
		else holes.push(`${what} was accepted until ${entry.until}, and that day is over: ${met.url}`);
	}
	return { red, said };
}

if (import.meta.main) {
	// npm ends with 1 where it found something, so only what it says counts.
	const { error, stdout } = spawnSync("npm", ["audit", "--json"], {
		cwd: ROOT,
		encoding: "utf8",
		maxBuffer: 2 ** 28,
		stdio: ["ignore", "pipe", "inherit"],
	});
	if (error) throw error;
	const canBring = canBringHoles(process.env);
	if (!canBring) console.log(`This pull request leaves ${JUDGED_BY.join(" and ")} as they are: no hole turns it red.`);
	const { red, said } = judged(stdout, ACCEPTED, Date.now(), canBring);
	for (const line of said) console.log(line);
	for (const line of red) console.error(line);
	process.exitCode = red.length > 0 ? 1 : 0;
}
