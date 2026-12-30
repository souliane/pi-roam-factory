// One pull request out of GitHub's answer to the question `PULLS`.

import type { Answer } from "./answer.ts";
import { FINDINGS_IN_TEXT, isAnswer, isFinding, isReview } from "./marks.ts";
import { overtakenIn } from "./overtaken.ts";
import type { People } from "./people.ts";
import {
	BRANCH_PREFIX,
	type Checks,
	type Comment,
	type MergeState,
	type Pull,
	type Remark,
	type Repository,
	type Thread,
} from "./things.ts";

const CHECKS: Readonly<Record<string, Checks>> = {
	SUCCESS: "green",
	FAILURE: "red",
	ERROR: "red",
	PENDING: "running",
	EXPECTED: "running",
};

const RED_CHECK = ["FAILURE", "ERROR", "TIMED_OUT", "CANCELLED", "ACTION_REQUIRED", "STARTUP_FAILURE"];

const MERGEABLE: Readonly<Record<string, MergeState | null>> = {
	MERGEABLE: null,
	CONFLICTING: "conflict",
	UNKNOWN: "unknown",
};

const MERGE_STATES: Readonly<Record<string, MergeState>> = {
	CLEAN: "clean",
	HAS_HOOKS: "clean",
	UNSTABLE: "clean", // a check is not green; the factory judges the checks itself
	BEHIND: "behind",
	BLOCKED: "blocked",
	DRAFT: "blocked",
	DIRTY: "conflict",
	UNKNOWN: "unknown",
};

/** `threads`: with their comments; `null`: none is open. */
export async function pullIn(
	node: Answer,
	threads: Answer | null,
	repository: Repository,
	label: string,
	people: People,
): Promise<Pull> {
	const head = node.at("headRefOid").text;
	const opinions = node.at("latestOpinionatedReviews", "nodes").list;
	const answers = await answersIn(node.at("comments", "nodes"), people);

	return {
		kind: "pull",
		number: node.at("number").number,
		title: node.at("title").text,
		url: node.at("url").text,
		body: node.at("body").text,
		...(await whoseItIs(node, repository, label, people)),
		draft: node.at("isDraft").flag,
		head,
		branch: node.at("headRefName").text,
		base: node.at("baseRefName").text,
		...checksIn(node.at("commits", "nodes"), head),
		mergeState: node.at("mergeable").oneOf(MERGEABLE) ?? node.at("mergeStateStatus").oneOf(MERGE_STATES),
		// Until GitHub has compared it, no file is listed.
		isEmpty: node.at("changedFiles").number === 0 && node.at("mergeable").text === "MERGEABLE",
		needsApproval: node.at("reviewDecision").maybe?.text === "REVIEW_REQUIRED",
		changesRequested: opinions.some(wantsChanges),
		closes: closedIssues(node.at("closingIssuesReferences", "nodes"), repository.name),
		threads: threads ? await threadsIn(threads.at("nodes"), repository.viewer, people) : [],
		remarks: remarksOn(head, node.at("own", "nodes").list, opinions, answers),
		answers: await commentsIn(answers, people),
		editedAt: node.at("lastEditedAt").maybe?.text ?? null,
		openedAt: node.at("createdAt").text,
		leftAlone: whyLeftAlone(node, threads),
	};
}

type Whose = Pick<Pull, "author" | "trusted" | "ours" | "isOwnBranch" | "isUpdate" | "openedByFactory" | "handedOver">;

async function whoseItIs(node: Answer, repository: Repository, label: string, people: People): Promise<Whose> {
	const branch = node.at("headRefName").text;
	const author = loginIn(node.at("author"));
	const isOwnBranch = !node.at("isCrossRepository").flag;
	// The owner of a fork can push to it whoever opened the pull request.
	const headIsTheAuthors = isOwnBranch || loginIn(node.at("headRepositoryOwner")) === author;
	const isUpdate = isOwnBranch && branch.startsWith("dependabot/") && isGitHubsUpdateBot(node.at("author"));
	const trusted = isUpdate || ((await people.wrote(node)) && headIsTheAuthors);
	const handedOver = hasLabel(node.at("labels", "nodes"), label);
	const openedByFactory = isOwnBranch && author === repository.viewer && branch.startsWith(BRANCH_PREFIX);
	const isForUs = openedByFactory || handedOver || isUpdate;
	return {
		author: author ?? "ghost",
		trusted,
		ours: trusted && isOwnBranch && branch !== repository.defaultBranch && isForUs,
		isOwnBranch,
		isUpdate,
		openedByFactory,
		handedOver,
	};
}

/** Only an app of GitHub can have this name with this type. */
function isGitHubsUpdateBot(author: Answer): boolean {
	return author.maybe?.at("__typename").text === "Bot" && loginIn(author) === "dependabot";
}

export function loginIn(author: Answer): string | null {
	return author.maybe?.at("login").text ?? null;
}

export function hasLabel(labels: Answer, label: string): boolean {
	return labels.list.some((entry) => entry.at("name").text.toLowerCase() === label.toLowerCase());
}

function closedIssues(issues: Answer, repository: string): readonly number[] {
	return issues.list
		.filter((issue) => issue.at("repository", "nameWithOwner").text === repository)
		.map((issue) => issue.at("number").number);
}

async function answersIn(comments: Answer, people: People): Promise<readonly Answer[]> {
	const answers: Answer[] = [];
	for (const comment of comments.list)
		if (isAnswer(comment.at("body").text) && (await people.wrote(comment))) answers.push(comment);
	return answers;
}

async function threadsIn(threads: Answer, viewer: string, people: People): Promise<readonly Thread[]> {
	const read: Thread[] = [];
	for (const thread of threads.list) {
		const comments = await commentsIn(thread.at("comments", "nodes").list, people);
		const first = comments[0];
		read.push({
			id: thread.at("id").text,
			path: thread.at("path").text,
			line: thread.at("line").maybe?.number ?? null,
			resolved: thread.at("isResolved").flag,
			byFactory: first?.author === viewer && isFinding(first.text),
			comments,
		});
	}
	return read;
}

async function commentsIn(comments: readonly Answer[], people: People): Promise<readonly Comment[]> {
	const read: Comment[] = [];
	for (const comment of comments)
		read.push({
			author: loginIn(comment.at("author")) ?? "ghost",
			trusted: await people.wrote(comment),
			text: comment.at("body").text,
			at: comment.at("createdAt").text,
		});
	return read;
}

/** Who still wants changes of this head: the factory's newest review of it, and people who may write. */
function remarksOn(
	head: string,
	own: readonly Answer[],
	opinions: readonly Answer[],
	answers: readonly Answer[],
): readonly Remark[] {
	const isAboutHead = (review: Answer) => review.at("commit").maybe?.at("oid").text === head;
	const newestOfFactory = own.findLast((review) => isReview(review.at("body").text) && isAboutHead(review));
	// Without this mark every finding of it is a thread.
	const ofFactory = newestOfFactory?.at("body").text.includes(FINDINGS_IN_TEXT) ? [newestOfFactory] : [];
	const ofPeople = opinions.filter((opinion) => wantsChanges(opinion) && isAboutHead(opinion));

	return [...ofFactory, ...ofPeople].map((review) => ({
		author: loginIn(review.at("author")) ?? "ghost",
		text: review.at("body").text,
		at: review.at("submittedAt").text,
		answered: answers.some((answer) => answer.at("createdAt").text > review.at("submittedAt").text),
	}));
}

function wantsChanges(opinion: Answer): boolean {
	return opinion.at("state").text === "CHANGES_REQUESTED";
}

type ChecksOfACommit = Pick<Pull, "checks" | "redChecks" | "runningChecks" | "cancelledRuns" | "endsUnseen">;

function checksIn(commits: Answer, head: string): ChecksOfACommit {
	const newest = commits.list[0]?.at("commit");
	// Another commit: GitHub has not caught up with the push.
	if (newest?.at("oid").text !== head)
		return { checks: "running", redChecks: [], runningChecks: [], cancelledRuns: [], endsUnseen: true };

	return checksOf(newest);
}

/** What the checks of a commit came to. */
export function checksOf(commit: Answer): ChecksOfACommit {
	const summed = sumOfChecks(commit);
	// GitHub sums up only the checks there are: a workflow may still be queued, or one of its jobs not made yet.
	const mayTurn = summed.checks === "green" || summed.checks === "none";
	const found: ChecksOfACommit = mayTurn && mayAWorkflowBeAtWork(commit) ? { ...summed, checks: "running" } : summed;
	// Only an open sum is sure to change when they are done.
	const sum = commit.at("statusCheckRollup").maybe?.at("state").text;
	const isOpen = sum === "PENDING" || sum === "EXPECTED";
	return found.checks === "running" && !isOpen ? { ...found, endsUnseen: true } : found;
}

/** What GitHub doesn't tell counts as at work. Another app's suite may stay queued for good, so it doesn't. */
function mayAWorkflowBeAtWork(commit: Answer): boolean {
	const suites = commit.at("checkSuites").maybe;
	if (suites === null || suites.at("pageInfo", "hasNextPage").flag) return true;
	return suites.at("nodes").list.some(isWorkflowAtWork);
}

/** One that took the place of a cancelled run may have no job yet. */
function isAWorkflowAtWork(commit: Answer): boolean {
	return (commit.at("checkSuites").maybe?.at("nodes").list ?? []).some(
		(suite) => suite.maybe !== null && isWorkflowAtWork(suite),
	);
}

function isWorkflowAtWork(suite: Answer): boolean {
	if (suite.maybe === null) return true;
	return suite.at("workflowRun").maybe !== null && suite.at("status").text !== "COMPLETED";
}

function sumOfChecks(commit: Answer): ChecksOfACommit {
	const rollup = commit.at("statusCheckRollup").maybe;
	if (rollup === null) return { checks: "none", redChecks: [], runningChecks: [], cancelledRuns: [] };
	const listed = rollup.at("contexts", "nodes").list;
	// What stands on another page could be the red one.
	const isWhole = !rollup.at("contexts", "pageInfo", "hasNextPage").flag;
	const overtaken = isWhole ? overtakenIn(listed) : new Set();
	const contexts = listed.filter((context) => !overtaken.has(context));
	const red = contexts.flatMap(redCheck);
	const cancelled = red.flatMap(({ cancelledRun }) => (cancelledRun === null ? [] : [cancelledRun]));
	const isOnlyCancelled = red.length > 0 && cancelled.length === red.length;
	const running = contexts.filter(isRunning).map(nameAndPage);
	// One that still runs may really fail, and a run asked for again can end it: some workflows allow one at a time.
	const isUndecided = isOnlyCancelled && (running.length > 0 || isAWorkflowAtWork(commit));
	return {
		checks: isUndecided ? "running" : sumOf(rollup.at("state").oneOf(CHECKS), contexts, overtaken.size > 0),
		redChecks: isUndecided ? [] : red.map(({ words }) => words),
		runningChecks: running,
		cancelledRuns: isOnlyCancelled && !isUndecided ? [...new Set(cancelled)] : [],
	};
}

/** GitHub's own sum, but where it counts a check that was overtaken: then the sum of the others, an end nobody knows being red. */
function sumOf(state: Checks, contexts: readonly Answer[], hasOvertaken: boolean): Checks {
	if (!hasOvertaken) return state;
	const ends = contexts.filter((context) => !isRunning(context)).map(endOf);
	if (ends.some((end) => !HOLDS_NOTHING_UP.includes(end))) return "red";
	if (ends.length < contexts.length) return "running";
	// Where all is left out, nothing was checked.
	return ends.includes("SUCCESS") ? "green" : state;
}

const HOLDS_NOTHING_UP = ["SUCCESS", "NEUTRAL", "SKIPPED"];

/** Empty: a job that hasn't ended. */
function endOf(context: Answer): string {
	const isRun = context.at("__typename").text === "CheckRun";
	return context.at(isRun ? "conclusion" : "state").maybe?.text ?? "";
}

function isRunning(context: Answer): boolean {
	const isRun = context.at("__typename").text === "CheckRun";
	return isRun ? endOf(context) === "" : ["PENDING", "EXPECTED"].includes(endOf(context));
}

type RedCheck = { readonly words: string; readonly cancelledRun: number | null };

/** The name and the page of a check that failed; nothing for any other. */
function redCheck(context: Answer): readonly RedCheck[] {
	const isRun = context.at("__typename").text === "CheckRun";
	const end = endOf(context);
	if (!RED_CHECK.includes(end)) return [];
	return [
		{
			words: nameAndPage(context),
			// Only GitHub's own runs can be asked for again.
			cancelledRun:
				isRun && end === "CANCELLED"
					? (context.at("checkSuite").maybe?.at("workflowRun").maybe?.at("databaseId").number ?? null)
					: null,
		},
	];
}

function nameAndPage(context: Answer): string {
	const isRun = context.at("__typename").text === "CheckRun";
	const page = context.at(isRun ? "detailsUrl" : "targetUrl").maybe?.text;
	return [context.at(isRun ? "name" : "context").text, ...(page ? [page] : [])].join(" ");
}

function whyLeftAlone(node: Answer, threads: Answer | null): string | null {
	const lists = [
		...["labels", "closingIssuesReferences", "reviewThreads", "latestOpinionatedReviews"].map((name) =>
			node.at(name),
		),
		...(threads ? threads.at("nodes").list.map((thread) => thread.at("comments")) : []),
	];
	const cutShort = lists.some((list) => list.at("pageInfo", "hasNextPage").flag);
	return cutShort
		? "It has more labels, linked issues or review comments than the factory can read, so it is left alone."
		: null;
}
