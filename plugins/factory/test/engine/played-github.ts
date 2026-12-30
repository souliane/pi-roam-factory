// The made-up shop acme/shop on GitHub: `gh` is answered from memory, git and the small programs are real ones in a
// temporary folder. What a test changes here is what GitHub says at the next question.

import { spawnSync } from "node:child_process";
import { closeSync, existsSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { NOT_STARTED, type Program, QUIET, type Ran, TOOK_TOO_LONG } from "../../engine/run.ts";
import { commitWith, type PlayedCommit } from "./played-checks.ts";
import { git } from "./played-git.ts";
import { glanceAnswer } from "./played-glance.ts";
import { type PlayedBlocker, restIssue, withRefusals } from "./played-issues.ts";
import { asGhGivesIt } from "./played-log.ts";
import { answerIn, commentOn, dated, type Edited } from "./played-threads.ts";

export const HEAD_1 = "1".repeat(40);
export const HEAD_2 = "2".repeat(40);
export const OWNER = "dana";
export const COLLEAGUE = "kim";
export const OUTSIDER = "stranger";

const TIES: Readonly<Record<string, string>> = { [OWNER]: "OWNER", [COLLEAGUE]: "COLLABORATOR" };

type Account = { __typename: string; login: string };
type Nodes<T> = { pageInfo: { hasNextPage: boolean }; nodes: T[] };
export type Written = { author: Account | null; authorAssociation: string; body: string; createdAt?: string };

export type PlayedIssue = Written &
	Edited & {
		number: number;
		title: string;
		url: string;
		labels: string[];
		open: boolean;
		timelineItems: { nodes: { createdAt: string }[] };
		/** `null`: one that the sign-in can't read. */
		blockedBy: { nodes: (PlayedBlocker | null)[] };
	};

export type PlayedReview = Written & { state: string; commit: { oid: string } | null; submittedAt: string };

export type PlayedThread = {
	id: string;
	isResolved: boolean;
	path: string;
	line: number | null;
	comments: Nodes<Written>;
};

type PlayedFile = {
	filename: string;
	status: string;
	previous_filename?: string;
	patch?: string;
	/** Left out: one line for each of the patch. */
	changes?: number;
};

export type PlayedPull = Written & {
	number: number;
	title: string;
	url: string;
	lastEditedAt: string | null;
	isDraft: boolean;
	isCrossRepository: boolean;
	headRepositoryOwner: { login: string } | null;
	headRefOid: string;
	headRefName: string;
	baseRefName: string;
	mergeable: string;
	mergeStateStatus: string;
	changedFiles: number;
	reviewDecision: string | null;
	labels: Nodes<{ name: string }>;
	closingIssuesReferences: Nodes<{ number: number; repository: { nameWithOwner: string } }>;
	commits: { nodes: { commit: PlayedCommit }[] };
	own: { nodes: PlayedReview[] };
	latestOpinionatedReviews: Nodes<PlayedReview>;
	comments: { nodes: (Written & { createdAt: string })[] };
	reviewThreads: Nodes<PlayedThread>;
	/** Not a field of GitHub's: how and when it ended. */
	ended: "merged" | "closed" | null;
	endedAt: string;
};

export type Refusal = { readonly stderr: string; readonly code?: number };
export type Call = { readonly args: readonly string[]; readonly stdin: string };

export function person(login: string): Account {
	return { __typename: "User", login };
}

/** What GitHub says of a text and its author. */
export function by(login: string, body = ""): Written {
	return { author: person(login), authorAssociation: TIES[login] ?? "NONE", body };
}

export function said(login: string, state: string, { head = HEAD_1, body = "" } = {}): PlayedReview {
	return { ...by(login, body), state, commit: { oid: head }, submittedAt: "2026-12-22T10:05:00Z" };
}

export function nodes<T>(...entries: T[]): Nodes<T> {
	return { pageInfo: { hasNextPage: false }, nodes: entries };
}

export class PlayedGitHub {
	/** The folder of this test, with everything in it. */
	readonly folder: string;
	readonly calls: Call[] = [];

	viewer = OWNER;
	pageSize = 50;
	/** What GitHub says is left of the hour's allowance. */
	allowance = { limit: 5000, remaining: 5000 };
	/** By its number: when a pull request or an issue was last changed, where a test says. */
	readonly changedAt = new Map<number, string>();
	readonly permissions: Record<string, string> = { [OWNER]: "admin", [COLLEAGUE]: "write" };
	/** By a part of the command line: what gh says instead of an answer. */
	refusals: Record<string, Refusal> = {};
	/** Answers of the REST API by their path; `repos/acme/shop/` left out. */
	readonly rest: Record<string, unknown> = {
		"branches/main": { protected: true },
		"rules/branches/main": [[]],
		"labels/factory": { name: "factory" },
	};
	readonly repository = {
		nameWithOwner: "acme/shop",
		url: "https://github.com/acme/shop",
		isPrivate: false,
		viewerPermission: "ADMIN",
		viewerDefaultMergeMethod: "SQUASH",
		mergeCommitAllowed: true,
		rebaseMergeAllowed: true,
		defaultBranchRef: { name: "main", target: commitWith("a".repeat(40), "SUCCESS") } as {
			name: string;
			target: PlayedCommit;
		} | null,
	};
	readonly issues = new Map<number, PlayedIssue>();
	readonly pulls = new Map<number, PlayedPull>();
	readonly reviews = new Map<number, { user: { login: string } | null; body: string }[]>();
	readonly files = new Map<number, PlayedFile[]>();
	hasGitleaks = true;
	/** What git says of its version; left out: what the real one says. */
	gitSays: string | undefined;
	/** Whether gh can upload files. */
	uploads = true;
	/** What gh uploaded, by its path. */
	readonly uploaded: string[] = [];
	/** What docker and dropdb were asked, and what they answer. Neither is there unless a test says so. */
	readonly outside: string[] = [];
	answerOutside: (line: string) => Ran = () => ({ code: NOT_STARTED, stdout: "", stderr: "" });
	/** Branches on GitHub, besides those of the pull requests and of a real origin. */
	readonly branches = new Set<string>();
	/** Somebody pushes this commit in the moment before the merge. */
	pushBeforeMerge: string | null = null;

	constructor() {
		this.folder = mkdtempSync(join(tmpdir(), "played-github-"));
	}

	/** Where the engine keeps its clone. */
	get clone(): string {
		return join(this.folder, "shop");
	}

	get origin(): string {
		return join(this.folder, "acme", "shop.git");
	}

	get writes(): readonly Record<string, unknown>[] {
		return this.calls
			.filter(({ args }) => args[1] === "--method")
			.map(({ args, stdin }) => ({ path: args[3], ...JSON.parse(stdin || "{}") }));
	}

	remove(): void {
		// The guard lets nobody write where it is.
		spawnSync("chmod", ["-R", "u+w", this.folder]);
		rmSync(this.folder, { recursive: true, force: true });
	}

	addIssue({ number = 7, ...values }: Partial<PlayedIssue> = {}): PlayedIssue {
		const issue: PlayedIssue = {
			...by(OWNER, "Customers want to give one."),
			number,
			title: "Add a gift card",
			url: `https://github.com/acme/shop/issues/${number}`,
			labels: ["factory"],
			open: true,
			lastEditedAt: null,
			timelineItems: { nodes: [] },
			blockedBy: { nodes: [] },
			...values,
		};
		this.issues.set(number, issue);
		return issue;
	}

	/** An open pull request of the factory's own, with green checks. */
	addPull({ number = 12, ...values }: Partial<PlayedPull> = {}): PlayedPull {
		const pull: PlayedPull = {
			...by(OWNER, "Closes #7"),
			number,
			title: "Add a gift card",
			url: `https://github.com/acme/shop/pull/${number}`,
			lastEditedAt: null,
			isDraft: false,
			isCrossRepository: false,
			headRepositoryOwner: { login: "acme" },
			headRefOid: HEAD_1,
			headRefName: "factory/7-add-a-gift-card",
			baseRefName: "main",
			mergeable: "MERGEABLE",
			mergeStateStatus: "CLEAN",
			changedFiles: 1,
			reviewDecision: null,
			labels: nodes(),
			closingIssuesReferences: nodes(),
			commits: { nodes: [] },
			own: { nodes: [] },
			latestOpinionatedReviews: nodes(),
			comments: { nodes: [] },
			reviewThreads: nodes(),
			ended: null,
			endedAt: "2026-12-22T23:00:00Z",
			...values,
		};
		if (values.commits === undefined) this.setChecks(pull, "SUCCESS");
		this.pulls.set(number, pull);
		return pull;
	}

	/** One check named "test"; `null`: no check at all. */
	setChecks(pull: PlayedPull, state: string | null): void {
		pull.commits = { nodes: [{ commit: commitWith(pull.headRefOid, state) }] };
	}

	/** Somebody's commit on main, with what its checks came to. */
	setMain(state: string | null, head = "b".repeat(40)): void {
		this.repository.defaultBranchRef = { name: "main", target: commitWith(head, state) };
	}

	push(pull: PlayedPull, head = HEAD_2): void {
		pull.headRefOid = head;
		this.setChecks(pull, "SUCCESS");
	}

	/** A comment on a line, in the thread of this name, each later than the last. */
	comment(pull: PlayedPull, login: string, text: string, id = "talk"): void {
		commentOn(pull, by(login, text), id);
	}

	readonly run = async ({ program, args, stdin = "", timeoutMs }: Program): Promise<Ran> => {
		if (program === "git" && args[0] === "--version" && this.gitSays !== undefined)
			return { code: 0, stdout: this.gitSays, stderr: "" };
		if (program === "gitleaks") return { code: this.hasGitleaks ? 0 : NOT_STARTED, stdout: "", stderr: "" };
		if (program === "docker" || program === "dropdb") {
			this.outside.push([program, ...args].join(" "));
			return this.answerOutside([program, ...args].join(" "));
		}
		return program === "gh" ? this.#gh(args, stdin, timeoutMs) : this.#start(program, args, timeoutMs, stdin);
	};

	#gh(args: readonly string[], stdin: string, timeoutMs: number): Ran {
		this.calls.push({ args, stdin });
		const line = args.join(" ");
		const refusal = Object.entries(this.refusals).find(([part]) => line.includes(part))?.[1];
		if (refusal) return { code: refusal.code ?? 1, stdout: "", stderr: refusal.stderr };
		if (args[0] === "pr") return this.#comment(args);
		if (args[0] === "repo") return this.#start("git", ["clone", "--quiet", this.origin, args[3] ?? ""], timeoutMs);
		try {
			const answer = args[1] === "graphql" ? this.#graphql(args) : this.#rest(args, stdin);
			return asGhGivesIt(answer, args);
		} catch (error) {
			if (!(error instanceof Error && error.name === REFUSED)) throw error;
			return { code: 1, stdout: "", stderr: error.message };
		}
	}

	/** On a fresh machine: git knows nobody unless a test writes `gitconfig`. */
	#start(program: string, args: readonly string[], timeout: number, input = ""): Ran {
		const env = {
			...{ ...process.env, ...QUIET },
			GIT_CONFIG_GLOBAL: join(this.folder, "gitconfig"),
			GIT_CONFIG_NOSYSTEM: "1",
		};
		// As on the factory's machine: a program that is given a text reads it from a file.
		writeFileSync(join(this.folder, ".given"), input);
		const stdin = openSync(join(this.folder, ".given"), "r");
		const { status, stdout, stderr, error } = spawnSync(program, args, {
			env,
			timeout,
			maxBuffer: 32 * 1024 * 1024,
			stdio: [stdin, "pipe", "pipe"],
			encoding: "utf8",
		});
		closeSync(stdin);
		const code = error && "code" in error && error.code === "ENOENT" ? NOT_STARTED : (status ?? TOOK_TOO_LONG);
		return { code, stdout: stdout ?? "", stderr: stderr ?? "" };
	}

	#graphql(args: readonly string[]): unknown {
		const given = Object.fromEntries(
			args.slice(2).flatMap((each) => {
				const at = each.indexOf("=");
				return at === -1 ? [] : [[each.slice(0, at), each.slice(at + 1)]];
			}),
		) as Record<string, string>;
		const question = given.query ?? "";

		if (question.includes("query Glance")) return glanceAnswer(this, given);
		if (question.includes("resolveReviewThread")) return this.#resolve(given.thread);
		if (question.includes("addPullRequestReviewThreadReply")) return this.#reply(given.thread, given.body ?? "");
		if (question.includes("node(id: $pull)")) {
			const pull = [...this.pulls.values()].find(({ number }) => given.pull === `pull-${number}`);
			return { data: { node: { reviewThreads: pull && dated(pull.reviewThreads) } } };
		}
		if (question.includes("viewer {")) {
			const viewer = { login: this.viewer, name: "Dana", databaseId: 42 };
			return { data: { viewer, repository: this.repository } };
		}
		if (question.includes("issues(states: OPEN")) {
			const wanted = (issue: PlayedIssue) => issue.open && issue.labels.includes(given.label ?? "");
			const issues = [...this.issues.values()].filter(wanted).map(({ labels, open, ...fields }) => fields);
			return withRefusals(this.#page("issues", issues, given.after), issues);
		}
		const pulls = [...this.pulls.values()].filter((pull) => pull.ended === null);
		return this.#page(
			"pullRequests",
			pulls.map(({ ended, endedAt, reviewThreads: { pageInfo, nodes: threads }, ...fields }) => ({
				...fields,
				id: `pull-${fields.number}`,
				reviewThreads: { pageInfo, nodes: threads.map(({ isResolved }) => ({ isResolved })) },
			})),
			given.after,
		);
	}

	#reply(id: string | undefined, body: string): unknown {
		for (const pull of this.pulls.values())
			for (const thread of pull.reviewThreads.nodes) if (thread.id === id) answerIn(thread, by(this.viewer, body));
		return { data: { addPullRequestReviewThreadReply: { comment: { id: "1" } } } };
	}

	#resolve(id: string | undefined): unknown {
		for (const pull of this.pulls.values())
			for (const thread of pull.reviewThreads.nodes) if (thread.id === id) thread.isResolved = true;
		return { data: { resolveReviewThread: { thread: { isResolved: true } } } };
	}

	#page(name: string, entries: readonly unknown[], after = "0"): object {
		const start = Number(after);
		const end = start + this.pageSize;
		const pageInfo = { hasNextPage: end < entries.length, endCursor: String(end) };
		return { data: { repository: { [name]: { pageInfo, nodes: entries.slice(start, end) } } } };
	}

	#rest(args: readonly string[], stdin: string): unknown {
		const path = args.slice(1).find((each) => each === "user" || each.includes("/")) ?? "";
		const short = path.replace(/^repos\/acme\/shop\//, "");
		const answers: readonly (readonly [RegExp, (found: string) => unknown])[] = [
			[/^collaborators\/(.+)\/permission$/, (login) => ({ permission: this.permissions[login] ?? "read" })],
			[/^issues\/(\d+)$/, (number) => restIssue(the(this.issues, number))],
			[/^user$/, () => ({ login: this.viewer })],
			[/^labels$/, () => JSON.parse(stdin)],
			[/^pulls$/, () => this.#open(JSON.parse(stdin))],
			[/^issues\/(\d+)\/comments\?/, (number) => [the(this.pulls, number).comments.nodes]],
			[/^issues\/(\d+)\/comments$/, (number) => this.#answer(the(this.pulls, number), JSON.parse(stdin))],
			[/^pulls\?head=acme:([^&]+)&/, (branch) => this.#newestOf(branch)],
			[/^pulls\/(\d+)$/, (number) => this.#pull(the(this.pulls, number), stdin)],
			[/^pulls\/(\d+)\/reviews$/, (number) => this.#review(the(this.pulls, number), JSON.parse(stdin))],
			[/^pulls\/(\d+)\/reviews\?/, (number) => [this.reviews.get(Number(number)) ?? []]],
			[/^pulls\/(\d+)\/files\?/, (number) => [(this.files.get(Number(number)) ?? FILES).map(withChanges)]],
			[/^contents\/(.+)$/, (path) => the(new Map(), path)],
			[/^compare\//, () => ({ behind_by: 0 })],
			[/^pulls\/(\d+)\/merge$/, (number) => this.#merge(the(this.pulls, number), JSON.parse(stdin))],
		];
		if (short in this.rest) return this.rest[short];
		for (const [pattern, answer] of answers) {
			const found = pattern.exec(decodeURIComponent(short));
			if (found) return answer(found[1] ?? "");
		}
		if (short.startsWith("branches/")) return this.#branch(decodeURIComponent(short.slice("branches/".length)));
		throw new Error(`The played GitHub has no answer to ${path}`);
	}

	/** As gh does it: what the text names in Markdown gets an address, whatever it is; the rest goes to its end. */
	#comment(args: readonly string[]): Ran {
		if (args.includes("--help")) return { code: 0, stdout: this.uploads ? "--attach file" : "", stderr: "" };
		const file = args[args.indexOf("--body-file") + 1] ?? "";
		let body = readFileSync(file, "utf8");
		for (const attached of args.filter((_, i) => args[i - 1] === "--attach")) {
			this.uploaded.push(attached);
			const address = `https://github.com/user-attachments/assets/${this.uploaded.length}`;
			body = body.replaceAll(`](${relative(dirname(file), attached)})`, `](${address})`);
		}
		const pull = the(this.pulls, args[2] ?? "");
		pull.comments.nodes.push({ ...by(this.viewer, body), createdAt: "2026-12-22T12:00:00Z" });
		return { code: 0, stdout: "", stderr: "" };
	}

	#branch(name: string): unknown {
		const real = existsSync(this.origin) ? git(this.origin, "for-each-ref", "--format=%(refname:short)") : "";
		if (!this.branches.has(name) && !real.split("\n").includes(name))
			throw refused("gh: Branch not found (HTTP 404)");
		return { name };
	}

	#open({ title, body, head, base }: Record<"title" | "body" | "head" | "base", string>): unknown {
		const number = Math.max(11, ...this.pulls.keys()) + 1;
		this.addPull({ number, title, body, headRefName: head, baseRefName: base });
		return { number };
	}

	/** With a text: it is the new one. */
	#pull(pull: PlayedPull, stdin: string): unknown {
		const { state = pull.ended, body = pull.body } = JSON.parse(stdin || "{}");
		Object.assign(pull, { ended: state, body, ...(body !== pull.body && { lastEditedAt: "2026-12-22T12:00:00Z" }) });
		return restPull(pull);
	}

	#answer(pull: PlayedPull, { body }: { readonly body: string }): unknown {
		pull.comments.nodes.push({ ...by(this.viewer, body), createdAt: "2026-12-22T12:00:00Z" });
		return { id: 1 };
	}

	#newestOf(branch: string): unknown {
		const newest = [...this.pulls.values()].findLast((pull) => pull.headRefName === branch);
		return newest ? [restPull(newest)] : [];
	}

	#review(pull: PlayedPull, sent: SentReview): unknown {
		const known = this.reviews.get(pull.number) ?? [];
		this.reviews.set(pull.number, [...known, { user: { login: this.viewer }, body: sent.body }]);
		const minute = String(pull.own.nodes.length).padStart(2, "0");
		const review = said(this.viewer, "COMMENTED", { head: sent.commit_id, body: sent.body });
		pull.own.nodes.push({ ...review, submittedAt: `2026-12-22T11:${minute}:00Z` });
		for (const { path, line, body } of sent.comments ?? []) {
			const id = `thread-${pull.reviewThreads.nodes.length + 1}`;
			const comments = nodes(by(this.viewer, body));
			pull.reviewThreads.nodes.push({ id, isResolved: false, path, line, comments });
		}
		return { id: 1 };
	}

	#merge(pull: PlayedPull, { sha }: { readonly sha: string }): unknown {
		pull.headRefOid = this.pushBeforeMerge ?? pull.headRefOid;
		if (sha !== pull.headRefOid)
			throw refused("gh: Head branch was modified. Review and try the merge again. (HTTP 409)");
		pull.ended = "merged";
		return { merged: true };
	}
}

type SentReview = {
	readonly commit_id: string;
	readonly body: string;
	readonly comments?: readonly { readonly path: string; readonly line: number; readonly body: string }[];
};

const REFUSED = "Refused";

/** What gh prints as an error when GitHub says no. */
function refused(words: string): Error {
	const error = new Error(words);
	error.name = REFUSED;
	return error;
}

function withChanges(file: PlayedFile): PlayedFile {
	return { changes: file.patch?.split("\n").length ?? 0, ...file };
}

const FILES: readonly PlayedFile[] = [
	{ filename: "logo.png", status: "added" },
	{
		filename: "src/cart.py",
		status: "modified",
		patch: "@@ -1,2 +1,3 @@ def total():\n a\n+b\n c\n@@ -9 +10,4 @@\n+d",
	},
];

function the<T>(things: ReadonlyMap<number, T>, number: string): T {
	const thing = things.get(Number(number));
	if (thing === undefined) throw refused("gh: Not Found (HTTP 404)");
	return thing;
}

function restPull({ number, author, ended, endedAt, headRefOid, isCrossRepository }: PlayedPull): unknown {
	return {
		state: ended === null ? "open" : "closed",
		merged: ended === "merged",
		merged_at: ended === "merged" ? endedAt : null,
		closed_at: ended === null ? null : endedAt,
		number,
		user: author && { login: author.login },
		head: { sha: headRefOid, repo: { full_name: isCrossRepository ? "somebody/shop" : "acme/shop" } },
	};
}
