// What the factory asks GitHub: one function per question, each with a typed answer.

import type { Answer } from "./answer.ts";
import { askGraphql, askGraphqlParts, askIfThere, askRest, askRestPages, sendRest } from "./gh.ts";
import type { People } from "./people.ts";
import { checksOf, hasLabel, loginIn, pullIn } from "./pull.ts";
import { ISSUES, PULLS, REPOSITORY, THREADS } from "./questions.ts";
import type { RunProgram } from "./run.ts";
import type { Item, PullToOpen, RepositoryEntry } from "./shapes.ts";
import type { Ending, Issue, Pull, PullBehind, PullNow, Repository } from "./things.ts";
import { LANDING_PREFIX } from "./things.ts";
import { says, Trouble } from "./trouble.ts";
import type { ChangedFile } from "./weakened.ts";

const GUARDING_RULES = ["pull_request", "required_status_checks", "update"];

export async function readRepository(run: RunProgram, name: string): Promise<Repository> {
	const data = await askAboutRepository(run, name);
	const repository = data.at("repository");
	const branch = repository.at("defaultBranchRef").maybe;
	if (branch === null) throw new Trouble(`${name} is empty: it has no default branch yet.`);

	const viewer = data.at("viewer");
	const login = viewer.at("login").text;
	// One that was cancelled there isn't run again: on the default branch it may be a delivery.
	const { checks, redChecks, endsUnseen } = checksOf(branch.at("target"));
	const permission = repository.at("viewerPermission").maybe?.text ?? "";
	const mergeMethod = repository.at("viewerDefaultMergeMethod").text.toLowerCase();
	const canRebase = repository.at("rebaseMergeAllowed").flag ? "rebase" : mergeMethod;
	return {
		name: repository.at("nameWithOwner").text,
		url: repository.at("url").text,
		defaultBranch: branch.at("name").text,
		viewer: login,
		viewerName: viewer.at("name").maybe?.text || login,
		viewerEmail: `${viewer.at("databaseId").number}+${login}@users.noreply.github.com`,
		mayWrite: ["ADMIN", "MAINTAIN", "WRITE"].includes(permission),
		isPublic: !repository.at("isPrivate").flag,
		mergeMethod,
		mergeEach: repository.at("mergeCommitAllowed").flag ? "merge" : canRebase,
		newest: { head: branch.at("target", "oid").text, checks, redChecks, ...(endsUnseen && { endsUnseen }) },
	};
}

async function askAboutRepository(run: RunProgram, name: string): Promise<Answer> {
	try {
		return await askGraphql(run, REPOSITORY, ownerAndName(name));
	} catch (error) {
		if (!says(error, "Could not resolve to a Repository")) throw error;
		const { text: login } = (await askRest(run, "user")).at("login");
		throw new Trouble(`There is no repository ${name} on GitHub, or @${login} may not see it.`, { cause: error });
	}
}

/** `not offered`: a private repository of a free plan has neither protection nor rules, so nobody can put that right. */
export type Protection = "there" | "missing" | "not offered";

export async function protectionOf(run: RunProgram, repository: Repository): Promise<Protection> {
	const branch = encodeURIComponent(repository.defaultBranch);
	if ((await askRest(run, `repos/${repository.name}/branches/${branch}`)).at("protected").flag) return "there";

	try {
		const rules = await askRestPages(run, `repos/${repository.name}/rules/branches/${branch}`);
		return rules.some((rule) => GUARDING_RULES.includes(rule.at("type").text)) ? "there" : "missing";
	} catch (error) {
		if (says(error, "Upgrade to GitHub")) return "not offered";
		// Who may not read the rules is told as before there were any.
		if (says(error, "HTTP 403") && !error.retry) return "missing";
		throw error;
	}
}

export async function isOnGitHub(run: RunProgram, repository: string, branch: string): Promise<boolean> {
	return (await askIfThere(run, `repos/${repository}/branches/${encodeURIComponent(branch)}`)) !== null;
}

/** The repositories the person signed in to gh may write to. */
export async function readWritableRepositories(run: RunProgram): Promise<readonly RepositoryEntry[]> {
	const path = "user/repos?affiliation=owner,collaborator,organization_member&per_page=100";
	return (await askRestPages(run, path))
		.filter((entry) => entry.at("permissions", "push").flag)
		.map((entry) => ({
			repository: entry.at("full_name").text,
			url: entry.at("html_url").text,
			public: !entry.at("private").flag,
			archived: entry.at("archived").flag,
			fork: entry.at("fork").flag,
		}));
}

export async function knowsLabel(run: RunProgram, repository: Repository, label: string): Promise<boolean> {
	return (await askIfThere(run, `repos/${repository.name}/labels/${encodeURIComponent(label)}`)) !== null;
}

export async function makeLabel(run: RunProgram, repository: Repository, label: string): Promise<void> {
	const body = { name: label, color: "1d76db", description: "Handed to the factory" };
	await sendRest(run, "POST", `repos/${repository.name}/labels`, body);
}

export async function readLabelledIssues(
	run: RunProgram,
	repository: Repository,
	label: string,
	people: People,
): Promise<readonly Issue[]> {
	const issues: Issue[] = [];
	for (const node of await everyPage(run, ISSUES, "issues", repository.name, { label })) {
		const number = node.at("number").number;
		issues.push({
			kind: "issue",
			key: `${repository.name}#${number}`,
			number,
			title: node.at("title").text,
			url: node.at("url").text,
			body: node.at("body").text,
			author: loginIn(node.at("author")),
			trusted: await people.wrote(node),
			editedAt: node.at("lastEditedAt").maybe?.text ?? null,
			isTheirWord: await people.leftAsItIs(node),
			reopenedAt: node.at("timelineItems", "nodes").list[0]?.at("createdAt").text ?? null,
			blockedBy: openOnes(node.at("blockedBy", "nodes"), repository.name),
		});
	}
	return issues;
}

/** The open ones of those that block an issue. A `null` among them can't be read by this sign-in, and blocks nothing. */
function openOnes(blockers: Answer, repository: string): readonly string[] {
	return blockers.list.flatMap(({ maybe: blocker }) => {
		if (blocker?.at("state").text !== "OPEN") return [];
		const its = blocker.at("repository", "nameWithOwner").text;
		return [`${its === repository ? "" : its}#${blocker.at("number").number}`];
	});
}

export async function readOpenPulls(
	run: RunProgram,
	repository: Repository,
	label: string,
	people: People,
): Promise<readonly Pull[]> {
	const pulls: Pull[] = [];
	for (const node of await everyPage(run, PULLS, "pullRequests", repository.name, { viewer: repository.viewer }))
		pulls.push(await pullIn(node, await readThreads(run, node), repository, label, people));
	return pulls;
}

/** With their comments. `null`: none is open. */
async function readThreads(run: RunProgram, pull: Answer): Promise<Answer | null> {
	const isOpen = pull.at("reviewThreads", "nodes").list.some((thread) => !thread.at("isResolved").flag);
	if (!isOpen) return null;
	return (await askGraphql(run, THREADS, { pull: pull.at("id").text })).at("node", "reviewThreads");
}

/** Null: it is still open and has its label. */
export async function readIssueEnding(
	run: RunProgram,
	repository: string,
	number: number,
	label: string,
): Promise<Ending | null> {
	const issue = await askIfThere(run, `repos/${repository}/issues/${number}`);
	if (issue === null) return "closed";
	return issue.at("state").text === "open" && hasLabel(issue.at("labels"), label) ? null : "closed";
}

export async function readPullNow(run: RunProgram, repository: string, number: number): Promise<PullNow> {
	const pull = await askIfThere(run, `repos/${repository}/pulls/${number}`);
	if (pull === null) return { ending: "closed", head: null };
	const closed = pull.at("state").text === "open" ? null : "closed";
	return { ending: pull.at("merged").flag ? "merged" : closed, head: pull.at("head", "sha").text };
}

/** How the newest pull request of a branch ended after `since`. Null: there is none that ended. */
export async function readBranchEnding(
	run: RunProgram,
	repository: string,
	branch: string,
	since: string,
): Promise<Ending | null> {
	const pull = (await askRest(run, newestOfBranch(repository, branch))).list[0];
	const closedAt = pull?.at("closed_at").maybe;
	if (pull === undefined || !closedAt || Date.parse(closedAt.text) < Date.parse(since)) return null;
	return pull.at("merged_at").maybe === null ? "closed" : "merged";
}

/** Of a pull request, itself; of an issue or a ticket, the newest one of its branch. Null: there is none. */
export async function readPullBehind(
	run: RunProgram,
	repository: string,
	{ kind, number, branch }: Pick<Item, "kind" | "number" | "branch">,
): Promise<PullBehind | null> {
	const pull =
		kind === "pull"
			? await askIfThere(run, `repos/${repository}/pulls/${number}`)
			: (await askRest(run, newestOfBranch(repository, branch ?? ""))).list[0];
	if (!pull) return null;
	return {
		number: pull.at("number").number,
		author: loginIn(pull.at("user")),
		head: pull.at("head", "sha").text,
		wasMerged: pull.at("merged_at").maybe !== null,
		isOwnBranch: pull.at("head", "repo").maybe?.at("full_name").text === repository,
	};
}

export async function readChangedFiles(
	run: RunProgram,
	repository: Repository,
	number: number,
): Promise<readonly ChangedFile[]> {
	const files = await askRestPages(run, `repos/${repository.name}/pulls/${number}/files?per_page=100`);
	return files.map((file) => ({
		name: file.at("filename").text,
		status: file.at("status").text,
		previousName: file.textIfThere("previous_filename"),
		changes: file.at("changes").number,
		patch: file.textIfThere("patch"),
	}));
}

/** The files of the newest commit on the default branch; `null`: more than GitHub lists at once. */
export async function readFileNames(
	run: RunProgram,
	{ name, newest }: Pick<Repository, "name" | "newest">,
): Promise<readonly string[] | null> {
	if (newest.head === "") return [];
	const tree = await askRest(run, `repos/${name}/git/trees/${newest.head}?recursive=1`);
	return tree.at("truncated").flag ? null : tree.at("tree").list.map((entry) => entry.at("path").text);
}

/** The places GitHub takes a review comment on, as "file:line": the lines of the new file that the change shows. */
export async function readChangedLines(
	run: RunProgram,
	repository: Repository,
	number: number,
): Promise<ReadonlySet<string>> {
	const lines = new Set<string>();
	for (const { name, patch } of await readChangedFiles(run, repository, number)) {
		for (const [, start, length] of (patch ?? "").matchAll(/^@@ -\S+ \+(\d+)(?:,(\d+))? @@/gm))
			for (let i = 0; i < Number(length ?? 1); i++) lines.add(`${name}:${Number(start) + i}`);
	}
	return lines;
}

export async function openPull(
	run: RunProgram,
	{ name, defaultBranch: base }: Repository,
	{ title, body, branch: head }: Pick<PullToOpen, "title" | "body" | "branch">,
): Promise<void> {
	await sendRest(run, "POST", `repos/${name}/pulls`, { title, head, base, body });
}

export async function rewriteText(
	run: RunProgram,
	repository: Repository,
	number: number,
	body: string,
): Promise<void> {
	await sendRest(run, "PATCH", `repos/${repository.name}/pulls/${number}`, { body });
}

export async function closePull(run: RunProgram, { name }: Repository, number: number): Promise<void> {
	await sendRest(run, "PATCH", `repos/${name}/pulls/${number}`, { state: "closed" });
}

/** GitHub refuses when the head is no longer this one. */
export async function merge(
	run: RunProgram,
	repository: Repository,
	{ number, branch, isOwnBranch }: Pick<Pull, "number" | "branch" | "isOwnBranch">,
	head: string,
): Promise<void> {
	const isLanding = isOwnBranch && branch.startsWith(LANDING_PREFIX);
	const body = { sha: head, merge_method: isLanding ? repository.mergeEach : repository.mergeMethod };
	await sendRest(run, "PUT", `repos/${repository.name}/pulls/${number}/merge`, body);
}

/**
 * Has GitHub merge into it what is new on the branch it goes to, if `head` is still its newest commit. False: it has all
 * of that. A `Trouble`: GitHub won't, for a conflict, a rule or a moment's trouble.
 */
export async function gotWhatIsNew(run: RunProgram, repository: string, pull: Pull): Promise<boolean | Trouble> {
	const range = `${encodeURIComponent(pull.base)}...${pull.head}`;
	try {
		const compared = await askRest(run, `repos/${repository}/compare/${range}`);
		if (compared.at("behind_by").number === 0) return false;
		const asked = { expected_head_sha: pull.head };
		await sendRest(run, "PUT", `repos/${repository}/pulls/${pull.number}/update-branch`, asked);
		return true;
	} catch (error) {
		if (!(error instanceof Trouble)) throw error;
		return error;
	}
}

function newestOfBranch(repository: string, branch: string): string {
	const head = encodeURIComponent(`${ownerAndName(repository).owner}:${branch}`);
	return `repos/${repository}/pulls?head=${head}&state=all&sort=created&direction=desc&per_page=1`;
}

async function everyPage(
	run: RunProgram,
	question: string,
	field: "issues" | "pullRequests",
	repository: string,
	variables: Readonly<Record<string, string>>,
): Promise<readonly Answer[]> {
	const nodes: Answer[] = [];
	let after: string | null = null;
	// A blocker that the sign-in may not read is refused alone: the rest of what GitHub says about the issues stands.
	const ask = question === ISSUES ? askGraphqlParts : askGraphql;
	do {
		const answer = await ask(run, question, { ...ownerAndName(repository), ...variables, after });
		const page: Answer = answer.at("repository", field);
		nodes.push(...page.at("nodes").list);
		after = page.at("pageInfo", "hasNextPage").flag ? page.at("pageInfo", "endCursor").text : null;
	} while (after !== null);
	return nodes;
}

function ownerAndName(repository: string): { readonly owner: string; readonly name: string } {
	const [owner = "", name = ""] = repository.split("/");
	return { owner, name };
}
