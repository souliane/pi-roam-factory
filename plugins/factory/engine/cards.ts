// The questions people are asked, and how their answers are read.

import { type Case, itPassedAndTheOwnerKnows, pullOf } from "./case.ts";
import { hidesSomething, textForAgents } from "./facts.ts";
import { CARDS, type Event } from "./flow.ts";
import { AS_PROPOSED, AS_WRITTEN, LEAVE_IT } from "./groundwork.ts";
import type { Ask, Card } from "./shapes.ts";
import { type Issue, isPull, type Pull, type Repository } from "./things.ts";
import { doubtOf, nameOf } from "./words.ts";

/** A card about a wish offers more than a yes and a no. */
type PlainCard = Exclude<Card, "check">;

/** The first choice of each card. */
export const YES: Record<PlainCard, string> = { outsider: "Yes, go ahead", merge: "Merge", stuck: "Try again" };
const REPAIR_IT = "Let an agent repair it";
const TOLD_THE_AUTHOR = "I told its author";
const NO: Record<PlainCard, string> = { outsider: "No", merge: "Not now", stuck: LEAVE_IT };
/** What Pi says when a person gave no answer. */
const NO_ANSWER = ["", "no", "declined", "expired"];

type Answered = { readonly event: Event; readonly words: string };

/** `words`: the person's own, where they are more than a choice. Only to doubts about a wish does anybody say more. */
export function readAnswer(card: Card, answer: string): Answered {
	if (card !== "check") return { event: saysYes(card, answer) ? "a person says yes" : "a person says no", words: "" };
	const said = answer.trim();
	const isOneOf = (...choices: readonly string[]) =>
		choices.some((choice) => choice.toLowerCase() === said.toLowerCase());
	if (isOneOf(...NO_ANSWER, LEAVE_IT)) return { event: "a person says no", words: "" };
	if (isOneOf(AS_PROPOSED)) return { event: "a person says yes", words: "" };
	return { event: "a person wants it as written", words: isOneOf(AS_WRITTEN) ? "" : said };
}

/** Anything but the first choice is a no, also a person's own words. */
function saysYes(card: PlainCard, answer: string): boolean {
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
		check: () => askBeforeBuilding(about, name, repository.name),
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
		text: text.slice(0, 4000),
		choices,
		links: [link],
	};
}

type Question = { readonly text: string; readonly choices: readonly string[] };

function askBeforeBuilding({ item: { groundwork }, thing }: Case, name: string, repository: string): Question {
	if (groundwork === null) throw new TypeError(`${name} was not checked`);
	const { verdict, why, instead, couldNotRead } = groundwork;
	const text = [
		`Shall an agent build ${name} in ${repository}? ${doubtOf(groundwork)}`,
		...(thing?.trusted === false ? [strangersWords(thing, repository)] : []),
		why,
		...(instead === null ? [] : [`Proposed: ${instead}`]),
		...(couldNotRead.length === 0 ? [] : [`It could not read: ${couldNotRead.join(", ")}.`]),
	].join("\n\n");
	const build = [...(instead === null ? [] : [AS_PROPOSED]), AS_WRITTEN];
	return { text, choices: verdict === "done" ? [LEAVE_IT, ...build] : [...build, LEAVE_IT] };
}

/** Their words may have made the agent propose something. */
function strangersWords({ author }: Issue | Pull, repository: string): string {
	const who = author === null ? "Someone" : `@${author}`;
	return `${who} wrote it and has no write access to ${repository}. The agent that says the following has read their text.`;
}

function askHowItGoesOn(about: Case, name: string, repository: string): Question {
	const { kind, title, note, secret, told } = about.item;
	if (kind === "main")
		return { text: `${title} in ${repository}. ${note} Shall an agent repair it?`, choices: [REPAIR_IT, NO.stuck] };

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
	const { weakened, told, forPerson } = about.item;
	const said = weakened.map((each) => `- ${each}`).join("\n");
	return [
		`Merge ${name} into ${pull.base}? ${checks}, and the review of ${pull.head.slice(0, 7)} passed.`,
		...(told === null ? [] : [`Told only to you: ${told}`]),
		...(forPerson === null ? [] : [`For you, since no commit can do it: ${forPerson}`]),
		...(said === "" ? [] : [`It touches its own checks. The review gives a reason for each:\n${said}`]),
	].join("\n\n");
}

/** The text itself is on the card: its page could show another one by the time a person reads it. */
function askAboutAnOutsider({ thing }: Case, name: string, repository: string): string {
	if (thing === null) throw new TypeError(`${name} is no longer open`);
	const author = thing.author === null ? "Someone" : `@${thing.author}`;
	const work = isPull(thing) ? "review (it reads the change and runs nothing of it)" : "build";
	return [
		`${author} has no write access to ${repository}. May an agent ${work} ${name}? ` +
			"Your yes holds for this text and commit only.",
		...(hidesSomething(thing) ? ["It also holds something that isn't visible. No agent gets that."] : []),
		textForAgents(thing).trim() || "(no text)",
	].join("\n\n");
}
