// The questions people are asked, and how their answers are read.

import { type Case, itPassedAndTheOwnerKnows, nothingToDo, pullOf } from "./case.ts";
import { hidesSomething, textForAgents } from "./facts.ts";
import { CARDS, type Event } from "./flow.ts";
import type { Ask, Card } from "./shapes.ts";
import { isPull, type Repository } from "./things.ts";
import { nameOf, strangersComments } from "./words.ts";

/** The choice of each card that says yes. */
export const YES: Record<Card, string> = { outsider: "Yes, go ahead", merge: "Merge", stuck: "Try again" };
const REPAIR_IT = "Let an agent repair it";
const TOLD_THE_AUTHOR = "I told its author";
const NO: Record<Card, string> = { outsider: "No", merge: "Not now", stuck: "Leave it" };
export function readAnswer(card: Card, answer: string): Event {
	return saysYes(card, answer) ? "a person says yes" : "a person says no";
}

/** Only a “yes”, or a choice that stands for it, says yes: all else is a no, also a person's own words. */
function saysYes(card: Card, answer: string): boolean {
	const yes = card === "stuck" ? [YES[card], REPAIR_IT, TOLD_THE_AUTHOR] : [YES[card]];
	return ["yes", ...yes.map((each) => each.toLowerCase())].includes(answer.trim().toLowerCase());
}

export function cardFor(about: Case, repository: Repository): Ask {
	const { item } = about;
	const card = CARDS[item.state];
	if (card === undefined) throw new TypeError(`${item.key} is ${item.state}: nobody is asked about that`);

	const name = item.number === null ? nameOf(item) : `${nameOf(item)} “${item.title}”`;
	const { text, choices } = {
		outsider: () => ({
			text: askAboutAnOutsider(about, name, repository.name),
			choices: [YES.outsider, NO.outsider],
		}),
		merge: () => ({ text: askToMerge(about, name), choices: [YES.merge, NO.merge] }),
		stuck: () => askHowItGoesOn(about, name, repository.name),
	}[card]();
	const link = item.url
		? { label: `${repository.name} ${nameOf(item)}`, url: item.url }
		: { label: repository.name, url: repository.url };
	return {
		type: "ask",
		key: item.key,
		card,
		text: cut(text),
		choices,
		links: [link],
	};
}

/** A question may have no more. */
const LONGEST = 4000;
const ROOM = 100;

/** Whoever says yes has to know that there is more than they see. */
function cut(text: string): string {
	if (text.length <= LONGEST) return text;
	const left = text.length - LONGEST + ROOM;
	return `${text.slice(0, LONGEST - ROOM).toWellFormed()}\n\n[Cut here: ${left} more characters don't fit on a card.]`;
}

type Question = { readonly text: string; readonly choices: readonly string[] };

function askHowItGoesOn(about: Case, name: string, repository: string): Question {
	const { kind, title, note, secret, told } = about.item;
	if (kind === "main")
		return { text: `${title} in ${repository}. ${note} Shall an agent repair it?`, choices: [REPAIR_IT, NO.stuck] };

	if (nothingToDo(about) !== null) {
		const text = `${name} in ${repository}: ${note} If that is so, close it on GitHub. Shall an agent look again?`;
		return { text, choices: [NO.stuck, YES.stuck] };
	}

	const isForOwnerOnly = secret !== null || (kind === "pull" && itPassedAndTheOwnerKnows(about));
	if (!isForOwnerOnly)
		return {
			text: `${name} in ${repository} is stuck. ${note} Shall an agent try again?`,
			choices: [YES.stuck, NO.stuck],
		};

	const { ours, author } = pullOf(about);
	const next = ours ? "Shall an agent repair it?" : `It is @${author}'s to repair. Tell them in private.`;
	const start = `The review of ${name} found something that isn't on GitHub, since it may be a weakness.`;
	const all = [secret, told].filter((each) => each !== null).join("\n\n");
	return { text: `${start} ${next}\n\n${all}`, choices: [ours ? REPAIR_IT : TOLD_THE_AUTHOR, NO.stuck] };
}

function askToMerge(about: Case, name: string): string {
	const pull = pullOf(about);
	const checks = pull.checks === "green" ? "Its checks are green" : "No check has run on it";
	const { weakened, told, forPerson, sensitive, rule } = about.item;
	const said = weakened.map((each) => `- ${each}`).join("\n");
	const comments = strangersComments(pull).trim();
	return [
		`Merge ${name} into ${pull.base}? ${checks}, and the review of ${pull.head.slice(0, 7)} passed.`,
		...(comments === "" ? [] : [`${comments} No agent reads such comments, and a merge passes them over.`]),
		...(sensitive.length === 0 ? [] : [secondLook(sensitive)]),
		...(rule === null ? [] : [newRule(rule)]),
		...(told === null ? [] : [`Told only to you: ${told}`]),
		...(forPerson === null ? [] : [`For you, since no commit can do it: ${forPerson}`]),
		...(said === "" ? [] : [`It touches its own checks. The review gives a reason for each:\n${said}`]),
	].join("\n\n");
}

function newRule(rule: string): string {
	const why = "Reviews found the same kind of mistake again, so it adds a rule for the agents to AGENTS.md";
	return `${why}: “${rule}” All later work goes by it.`;
}

function secondLook(files: readonly string[]): string {
	const some = files.slice(0, 5).join(", ");
	const more = files.length > 5 ? ` and ${files.length - 5} more` : "";
	return `It changes files you marked: ${some}${more}. A second agent looked for mistakes with security and money alone, and found none.`;
}

function askAboutAnUpdate(name: string, repository: string): string {
	return [
		`Dependabot updates packages of ${repository}. May an agent try ${name}? It runs their new versions on the machine of ` +
			"the agents, also what they do while they are installed.",
		"In a version that is only hours old, nobody may have found yet what doesn't belong there. What is new stands on " +
			"GitHub; other projects wrote it, so no agent reads it.",
		"Your yes holds for this commit, and for what an agent repairs on it.",
	].join("\n\n");
}

/** The text itself is on the card: its page could show another one by the time a person reads it. */
function askAboutAnOutsider({ thing }: Case, name: string, repository: string): string {
	if (thing === null) throw new TypeError(`${name} is no longer open`);
	if (isPull(thing) && thing.isUpdate) return askAboutAnUpdate(name, repository);
	const author = thing.author === null ? "Someone" : `@${thing.author}`;
	const work = isPull(thing) ? "review (it reads the change and runs nothing of it)" : "build";
	return [
		`${author} has no write access to ${repository}. May an agent ${work} ${name}? ` +
			"Your yes holds for this text and commit only.",
		...(hidesSomething(thing) ? ["It also holds something that isn't visible. No agent gets that."] : []),
		textForAgents(thing).trim() || "(no text)",
	].join("\n\n");
}
