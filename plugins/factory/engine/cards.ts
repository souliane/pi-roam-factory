// The questions people are asked, and how their answers are read.

import { type Case, itPassedAndTheOwnerKnows, pullOf } from "./case.ts";
import { hidesSomething, textForAgents } from "./facts.ts";
import { CARDS } from "./flow.ts";
import type { Ask, Card } from "./shapes.ts";
import { isPull, type Repository } from "./things.ts";
import { nameOf } from "./words.ts";

/** The first choice of each card. */
export const YES: Record<Card, string> = { outsider: "Yes, go ahead", merge: "Merge", stuck: "Try again" };
const REPAIR_IT = "Let an agent repair it";
const TOLD_THE_AUTHOR = "I told its author";
const NO: Record<Card, string> = { outsider: "No", merge: "Not now", stuck: "Leave it" };

/** Anything but the first choice is a no, also a person's own words. */
export function saysYes(card: Card, answer: string): boolean {
	const yes = card === "stuck" ? [YES[card], REPAIR_IT, TOLD_THE_AUTHOR] : [YES[card]];
	return ["yes", ...yes.map((each) => each.toLowerCase())].includes(answer.trim().toLowerCase());
}

export function cardFor(about: Case, repository: Repository): Ask {
	const { item } = about;
	const card = CARDS[item.state];
	if (card === undefined) throw new TypeError(`${item.key} is ${item.state}: nobody is asked about that`);

	const name = item.number === null ? nameOf(item) : `${nameOf(item)} “${item.title}”`;
	const { text, yes } = {
		outsider: () => ({ text: askAboutAnOutsider(about, name, repository.name), yes: YES.outsider }),
		merge: () => ({ text: askToMerge(about, name), yes: YES.merge }),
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
		choices: [yes, NO[card]],
		links: [link],
	};
}

type Question = { readonly text: string; readonly yes: string };

function askHowItGoesOn(about: Case, name: string, repository: string): Question {
	const { kind, title, note, secret, told } = about.item;
	if (kind === "main") return { text: `${title} in ${repository}. ${note} Shall an agent repair it?`, yes: REPAIR_IT };

	const isForOwnerOnly = secret !== null || (kind === "pull" && itPassedAndTheOwnerKnows(about));
	if (!isForOwnerOnly)
		return { text: `${name} in ${repository} is stuck. ${note} Shall an agent try again?`, yes: YES.stuck };

	const { ours, author } = pullOf(about);
	const next = ours ? "Shall an agent repair it?" : `It is @${author}'s to repair. Tell them in private.`;
	const start = `The review of ${name} found something that isn't on GitHub, since it may be a weakness.`;
	const all = [secret, told].filter((each) => each !== null).join("\n\n");
	return { text: `${start} ${next}\n\n${all}`, yes: ours ? REPAIR_IT : TOLD_THE_AUTHOR };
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
