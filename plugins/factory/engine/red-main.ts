// The default branch when its checks fail: one piece of work of its own, and nothing is merged until it is green again.

import { DONE, type Item, type TickInput } from "./shapes.ts";
import { type Issue, isPull, type Pull, REPAIR_BRANCH_PREFIX, type Repository } from "./things.ts";

const MARK = "#red-";

/** The work of repairing the default branch, asked about before an agent starts. `null`: it isn't red. */
export function repairOfMain({ items }: TickInput, repository: Repository): Issue | null {
	if (!isRed(items, repository)) return null;
	const { name, url, defaultBranch, newest } = repository;
	const merged = items.filter(({ kind, state }) => kind === "pull" && state === "merged");
	const last = merged.toSorted((a, b) => Date.parse(a.since) - Date.parse(b.since)).at(-1);
	// It needn't be the cause: somebody may have pushed since.
	const lastMerge = last ? `The factory's last merge into it was #${last.number}.` : "";
	const failing = newest.redChecks.map((check) => `- ${check}`).join("\n");
	return {
		kind: "issue",
		key: openRepair(items)?.key ?? `${name}${MARK}${newest.head.slice(0, 7)}`,
		number: null,
		title: `${defaultBranch} is red`,
		url: `${url}/commits/${encodeURIComponent(defaultBranch)}`,
		body: `The checks of the newest commit on ${defaultBranch} fail. Find the cause and repair it. ${lastMerge}\n\n${failing}`.trim(),
		author: null,
		trusted: true,
		editedAt: null,
		reopenedAt: null,
	};
}

/** What holds every merge into the default branch, but not that of the repair itself. */
export function isHeldByMain(pull: Pull, items: readonly Item[], repository: Repository): boolean {
	const isElsewhere = pull.base !== repository.defaultBranch || pull.branch.startsWith(REPAIR_BRANCH_PREFIX);
	return !isElsewhere && isRed(items, repository);
}

/** Its pull request, while nothing else is merged. Never a stranger's, whatever they call their branch. */
export function isTheRepairOfMain(pull: Pull, items: readonly Item[], repository: Repository): boolean {
	return repairsMain(pull, repository) && isRed(items, repository);
}

/** Empty for a pull request that goes elsewhere: that the default branch moves says nothing about it. */
export function newestFor(thing: Issue | Pull | null, { defaultBranch, newest }: Repository): string {
	return thing !== null && isPull(thing) && thing.base !== defaultBranch ? "" : newest.head;
}

/** Also once main is green again. */
export function repairsMain({ ours, base, branch }: Pull, { defaultBranch }: Repository): boolean {
	return ours && base === defaultBranch && branch.startsWith(REPAIR_BRANCH_PREFIX);
}

export function isRepairOfMain(key: string): boolean {
	return key.includes(MARK);
}

export function repairBranch(key: string): string {
	return `${REPAIR_BRANCH_PREFIX}${key.slice(key.indexOf(MARK) + MARK.length)}`;
}

/** Once red, it is red until it is green: running checks say nothing yet. */
export function isRed(items: readonly Item[], { newest }: Repository): boolean {
	return newest.checks === "red" || (openRepair(items) !== undefined && newest.checks !== "green");
}

/** A no holds until the branch was green again. */
function openRepair(items: readonly Item[]): Item | undefined {
	return items.find(({ kind, state }) => kind === "main" && (state === "declined" || !DONE.includes(state)));
}
