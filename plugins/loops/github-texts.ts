// Issues and pull requests as a loop's session gets to read them: those of people who may write to the repository whole, of
// everybody else only the number, the link, the author and the dates. A session has a shell and works by itself, so a
// stranger's text must not reach it: somebody may have hidden an order in it. A title and the name of a branch are text,
// too.

import { fieldsOf } from "../shared/json.ts";
import type { Listed, LookAtGitHub, Open, Read } from "./result.ts";

/** What a session hears while GitHub refuses since it was asked too much. */
export const ASKS_FOR_A_PAUSE = "GitHub asks for a pause (rate limit). Wait some minutes before you ask again.";

/** Asks GitHub's REST API; a list comes whole, all pages in one. Rejects with GitHub's words, or `ASKS_FOR_A_PAUSE`. */
export type AskGitHub = (path: string, how?: "list") => Promise<unknown>;

/** So many titles at a time: an answer of some 50,000 characters. */
const OURS_MAX = 100;
const STRANGERS_MAX = 30;
/** So much of what was said at a time, in bytes of its JSON; a longer comment comes alone. */
const SAID_BYTES = 40_000;

export async function openOnes(ask: AskGitHub, repository: string, skip = 0): Promise<Open> {
	const people = new People(ask, repository);
	const at = `repos/${repository}`;
	const pulls = new Map((await listOf(ask, `${at}/pulls?state=open&per_page=100`)).map((pull) => [pull.number, pull]));
	const all = await listOf(ask, `${at}/issues?state=open&sort=updated&direction=asc&per_page=100`);
	const listed: Listed[] = [];
	for (const one of all) listed.push(await shown(people, one, pulls.get(one.number), repository));
	const ours = listed.filter(({ title }) => title !== null);
	const strangers = listed.filter(({ title }) => title === null);
	return {
		ours: ours.slice(skip, skip + OURS_MAX),
		allOurs: ours.length,
		strangers: strangers.length,
		someStrangers: strangers.slice(0, STRANGERS_MAX),
	};
}

/** One of them with its text and what was said about it, open or not; of that, what came after `since`, from `skip` on. */
export async function oneOf(
	ask: AskGitHub,
	repository: string,
	number: number,
	{ since, skip = 0 }: Pick<LookAtGitHub, "since" | "skip"> = {},
): Promise<Read> {
	const people = new People(ask, repository);
	const at = `repos/${repository}`;
	const one = thingIn(await ask(`${at}/issues/${number}`));
	const pull = one.pull_request === undefined ? undefined : thingIn(await ask(`${at}/pulls/${number}`));
	const spoken = await listOf(ask, `${at}/issues/${number}/comments?per_page=100`);
	if (pull !== undefined)
		for (const more of ["reviews", "comments"])
			spoken.push(...(await listOf(ask, `${at}/pulls/${number}/${more}?per_page=100`)));
	const said: Read["said"] = [];
	let leftOut = 0;
	for (const each of spoken)
		if (await people.wrote(each)) said.push({ author: authorOf(each), at: dateOf(each), text: textIn(each.body) });
		else leftOut += 1;
	const newer = said
		.filter(({ text, at }) => text !== "" && (since === undefined || at > since))
		.sort((a, b) => a.at.localeCompare(b.at));
	return {
		...(await shown(people, one, pull, repository)),
		state: pull?.merged === true ? "merged" : textIn(one.state),
		text: (await people.wrote(one)) ? textIn(one.body) : null,
		said: firstPartOf(newer.slice(skip)),
		allSaid: newer.length,
		leftOut,
	};
}

/** As many from the beginning as fit into one answer, and one at least. */
function firstPartOf(said: Read["said"]): Read["said"] {
	let left = SAID_BYTES;
	const over = said.findIndex((each) => {
		left -= Buffer.byteLength(JSON.stringify(each));
		return left < 0;
	});
	return over < 0 ? said : said.slice(0, Math.max(over, 1));
}

async function shown(people: People, one: Thing, pull: Thing | undefined, repository: string): Promise<Listed> {
	const isOurs = await people.wrote(one);
	const kind = one.pull_request === undefined ? "issue" : "pull request";
	return {
		kind,
		number: one.number,
		// Made here: of what GitHub sends about a stranger's nothing is passed on that could be a text.
		url: `https://github.com/${repository}/${kind === "issue" ? "issues" : "pull"}/${one.number}`,
		author: authorOf(one),
		created: dateOf(one),
		updated: textIn(one.updated_at),
		title: isOurs ? textIn(one.title) : null,
		branch: isOurs && isIn(repository, pull) ? textIn(fieldsOf(pull?.head).ref) : null,
		labels: isOurs ? labelsOf(one) : null,
		wanted: isWanted(one),
		reopened: one.state_reason === "reopened",
	};
}

function labelsOf({ labels }: Thing): string[] {
	return Array.isArray(labels) ? labels.map((label) => textIn(fieldsOf(label).name)) : [];
}

/** `blocking` counts the open issues that wait for it. */
function isWanted({ assignees, issue_dependencies_summary: summary }: Thing): boolean {
	return (Array.isArray(assignees) && assignees.length > 0) || Number(fieldsOf(summary).blocking) > 0;
}

/** Whether the branch of `pull` is in the repository itself, not in a fork. */
function isIn(repository: string, pull: Thing | undefined): boolean {
	const home = textIn(fieldsOf(fieldsOf(pull?.head).repo).full_name);
	return home !== "" && home.toLowerCase() === repository.toLowerCase();
}

/** What GitHub calls who it ties to a repository. Only these are asked about; each may still be allowed only to read. */
const TIED: readonly unknown[] = ["OWNER", "MEMBER", "COLLABORATOR"];

/** Who may write to the repository, asked once for each person. */
class People {
	readonly #ask: AskGitHub;
	readonly #repository: string;
	readonly #known = new Map<string, Promise<boolean>>();

	constructor(ask: AskGitHub, repository: string) {
		this.#ask = ask;
		this.#repository = repository;
	}

	/** Whether a person who may write there wrote `text`. A program passes on what strangers write, so it counts as one. */
	async wrote({ user, author_association: tie }: Thing): Promise<boolean> {
		const { login, type } = fieldsOf(user);
		if (type !== "User" || !TIED.includes(tie) || typeof login !== "string") return false;
		const known = this.#known.get(login) ?? this.#mayWrite(login);
		this.#known.set(login, known);
		return known;
	}

	/** Where GitHub doesn't say, such as of a repository that isn't ours, nobody may. */
	async #mayWrite(login: string): Promise<boolean> {
		const path = `repos/${this.#repository}/collaborators/${encodeURIComponent(login)}/permission`;
		try {
			return ["admin", "write"].includes(textIn(fieldsOf(await this.#ask(path)).permission));
		} catch (error) {
			// GitHub didn't get to the question, which makes nobody a stranger.
			if (error instanceof Error && error.message === ASKS_FOR_A_PAUSE) throw error;
			return false;
		}
	}
}

/** What GitHub sent, of which each field is looked at before it is used. */
type Thing = Readonly<Record<string, unknown>> & { readonly number: number };

function thingIn(value: unknown): Thing {
	const { number, ...rest } = fieldsOf(value);
	return { ...rest, number: typeof number === "number" ? number : 0 };
}

async function listOf(ask: AskGitHub, path: string): Promise<Thing[]> {
	const list = await ask(path, "list");
	return Array.isArray(list) ? list.map(thingIn) : [];
}

function textIn(value: unknown): string {
	return typeof value === "string" ? value : "";
}

/** A name on GitHub has only letters, digits and dashes; anything else is none. */
function authorOf({ user }: Thing): string {
	const name = textIn(fieldsOf(user).login);
	return /^[A-Za-z0-9-]+(\[bot\])?$/.test(name) ? name : "ghost";
}

function dateOf(thing: Thing): string {
	return textIn(thing.created_at) || textIn(thing.submitted_at);
}
