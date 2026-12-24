// Reads from GitHub what one tick of a loop needs, and nothing more.

import { KINDS } from "./decide.ts";
import {
	isOnGitHub,
	readBranchEnding,
	readIssueEnding,
	readLabelledIssues,
	readOpenPulls,
	readPullNow,
	readRepository,
} from "./github.ts";
import { asIssue, keyOf } from "./identity.ts";
import { People } from "./people.ts";
import { repairOfMain } from "./red-main.ts";
import type { RunProgram } from "./run.ts";
import type { Item, Seen, TickInput } from "./shapes.ts";
import type { Ending, Issue, Pull } from "./things.ts";
import { Trouble } from "./trouble.ts";

type Endings = Seen["endings"];

export async function look(run: RunProgram, given: TickInput): Promise<Seen> {
	const repository = await readRepository(run, given.repository);
	const { name, viewer } = repository;
	if (!repository.mayWrite)
		throw new Trouble(`@${viewer} may only read ${name}. The factory needs an account that may write there.`);

	const people = new People(run, name);
	const { label } = given.settings;
	const pulls = await readOpenPulls(run, repository, label, people);
	const issues = await readLabelledIssues(run, repository, label, people);
	const isCode = given.loop === "code";
	const repair = repairOfMain(given, repository);
	const tickets = given.tickets.map((ticket) => asIssue(ticket, name));
	const work = [...(repair ? [repair] : []), ...issues, ...tickets];
	// What isn't on GitHub yet is reviewed and repaired by the loops that do so with pull requests.
	const isHere = ({ key }: Issue) => given.items.some((item) => item.key === key && item.unsent !== null);
	const things = isCode ? work : [...pulls, ...work.filter(isHere)];

	const ended = new Set(given.runs.filter(({ task }) => task === "code").map(({ key }) => key));
	const built = given.items.filter(({ key, state }) => state === "building" && ended.has(key));

	return {
		repository,
		things,
		pulls,
		issues,
		endings: await endingsOf(missingFrom(things, given, name), (item) => endingOf(run, item, name, label)),
		ownPullEndings: await endingsOf(isCode ? withoutOpenPull(pulls, given) : [], (item) =>
			readBranchEnding(run, name, item.branch ?? "", item.since),
		),
		pushed: await pushedOf(built, (item) => isOnGitHub(run, name, item.branch ?? "")),
	};
}

/** What is no longer on GitHub's list of open things. Missing is not the same as closed, so each is asked for. */
function missingFrom(
	things: readonly (Issue | Pull)[],
	{ items, loop }: TickInput,
	repository: string,
): readonly Item[] {
	const seen = new Set(things.map((thing) => keyOf(thing, repository)));
	return items.filter(
		({ key, kind, state }) => KINDS[loop].includes(kind) && !["merged", "closed"].includes(state) && !seen.has(key),
	);
}

function withoutOpenPull(pulls: readonly Pull[], { items }: TickInput): readonly Item[] {
	const open = new Set(pulls.filter(({ isOwnBranch }) => isOwnBranch).map(({ branch }) => branch));
	return items.filter(
		({ kind, state, branch }) =>
			KINDS.code.includes(kind) && ["building", "proposed"].includes(state) && branch !== null && !open.has(branch),
	);
}

async function pushedOf(items: readonly Item[], isThere: (item: Item) => Promise<boolean>): Promise<Seen["pushed"]> {
	const pushed = new Set<string>();
	for (const item of items) if (await isThere(item)) pushed.add(item.key);
	return pushed;
}

async function endingsOf(items: readonly Item[], ask: (item: Item) => Promise<Ending | null>): Promise<Endings> {
	const endings = new Map<string, Ending>();
	for (const item of items) {
		const ending = await ask(item);
		if (ending !== null) endings.set(item.key, ending);
	}
	return endings;
}

async function endingOf(run: RunProgram, item: Item, repository: string, label: string): Promise<Ending | null> {
	if (item.number === null) return "closed";
	if (item.kind === "pull") return (await readPullNow(run, repository, item.number)).ending;
	return readIssueEnding(run, repository, item.number, label);
}
