// An issue or a pull request as an agent in a chat reads it: its text, what was said since, the reviews and the checks. A
// chat can write tickets, which agents with all tools take as a person's order, so it gets no word of anybody who may not
// write to the repository, not even one that was allowed for a session of its own: only how many were left out.

import type { Answer } from "./answer.ts";
import { askRest, askRestPages } from "./gh.ts";
import { visibleText } from "./marks.ts";
import { People } from "./people.ts";
import type { RunProgram } from "./run.ts";

type Said = { readonly author: string; readonly text: string };
type Review = Said & { readonly verdict: string };

export type OnGitHub = {
	readonly kind: "issue" | "pull request";
	readonly url: string;
	/** `open`, `closed` or `merged`. */
	readonly state: string;
	readonly author: string;
	/** `null`: left out, as `text`. */
	readonly title: string | null;
	readonly text: string | null;
	/** The newest last. */
	readonly comments: readonly Said[];
	/** Of a pull request; the newest last. */
	readonly reviews: readonly Review[];
	/** How many comments and reviews were left out. */
	readonly leftOut: number;
	/** Of a pull request's newest commit. An outsider's change can name them, so those have numbers only. */
	readonly checks: readonly { readonly name: string; readonly outcome: string }[];
};

export async function readOnGitHub(run: RunProgram, repository: string, number: number): Promise<OnGitHub> {
	const at = `repos/${repository}`;
	const people = new People(run, repository);
	const issue = await askRest(run, `${at}/issues/${number}`);
	const isTrusted = await people.wroteInRest(issue);
	const comments = await askRestPages(run, `${at}/issues/${number}/comments?per_page=100`);
	const ours = await trusted(people, comments);
	const about = {
		url: issue.at("html_url").text,
		author: authorOf(issue),
		title: isTrusted ? visibleText(issue.at("title").text) : null,
		text: isTrusted ? textOf(issue) : null,
		comments: ours.map(said),
	};
	const leftOut = comments.length - ours.length;
	if (!issue.has("pull_request"))
		return { ...about, kind: "issue", state: issue.at("state").text, reviews: [], leftOut, checks: [] };

	const pull = await askRest(run, `${at}/pulls/${number}`);
	const reviews = await askRestPages(run, `${at}/pulls/${number}/reviews?per_page=100`);
	const ourReviews = await trusted(people, reviews);
	return {
		...about,
		kind: "pull request",
		state: pull.at("merged").flag ? "merged" : pull.at("state").text,
		reviews: ourReviews.map((review) => ({ ...said(review), verdict: review.at("state").text.toLowerCase() })),
		leftOut: leftOut + reviews.length - ourReviews.length,
		checks: await checksOf(run, `${at}/commits/${pull.at("head", "sha").text}`, isTrusted),
	};
}

async function checksOf(run: RunProgram, commit: string, isTrusted: boolean): Promise<OnGitHub["checks"]> {
	const checks = (await askRest(run, `${commit}/check-runs?per_page=100`)).at("check_runs").list;
	return checks.map((each, at) => ({
		name: isTrusted ? each.at("name").text : `check ${at + 1}`,
		outcome: each.at("conclusion").maybe?.text ?? each.at("status").text,
	}));
}

async function trusted(people: People, all: readonly Answer[]): Promise<readonly Answer[]> {
	const kept: Answer[] = [];
	for (const each of all) if (await people.wroteInRest(each)) kept.push(each);
	return kept;
}

function said(answer: Answer): Said {
	return { author: authorOf(answer), text: textOf(answer) };
}

function authorOf(answer: Answer): string {
	return answer.at("user").maybe?.at("login").text ?? "ghost";
}

function textOf(answer: Answer): string {
	return visibleText(answer.textIfThere("body") ?? "").trim();
}
