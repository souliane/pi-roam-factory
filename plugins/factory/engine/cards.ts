// The questions people are asked, and how their answers are read.

import { isAsidesCard, namedOnItsCard } from "./after.ts";
import { type Case, itPassedAndTheOwnerKnows, nothingToDo, pullOf } from "./case.ts";
import { itIsOursAndChangesNothing } from "./case-empty.ts";
import { itsRepairsAreOver } from "./case-repairs.ts";
import { hidesSomething, textForAgents } from "./facts.ts";
import { CARDS, type Event } from "./flow.ts";
import { isEachAsked, isInLine } from "./line.ts";
import { visibleText } from "./marks.ts";
import { SEND_IT, TOLD_THE_AUTHOR } from "./own-words.ts";
import { EVERY_MERGE } from "./sensitive.ts";
import { type Ask, type Card, DONE, type State, type Withdraw } from "./shapes.ts";
import { isPull, type Pull, type Repository, unansweredWords } from "./things.ts";
import { nameOf, strangersComments, timesOf } from "./words.ts";

/** The choice of each card that says yes. */
export const YES: Record<Card, string> = { outsider: "Yes, go ahead", merge: "Merge", stuck: "Try again" };
const REPAIR_IT = "Let an agent repair it";
const CLOSE_IT = "Close it";
const NO: Record<Card, string> = { outsider: "No", merge: "Not now", stuck: "Leave it" };
/** A yes says yes, with words or without. All else that comes with words is what the person wants done. */
export function readAnswer(card: Card, answer: string, words = "", isByOutsider = false): Event {
	if (saysYes(card, answer)) return "a person says yes";
	// No words merge: they, or “Not now” with them, say what is to be changed first.
	if (words !== "" && card === "merge") return "sent back with a wish";
	// On a stranger's work a button decides: words alone never start an agent on it.
	return words !== "" && answer === "" && card === "stuck" && !isByOutsider ? "a person says yes" : "a person says no";
}

/** Words are what is to be in it after all. */
export function readClosing(answer: string, words: string): Event {
	if (answer.trim().toLowerCase() === CLOSE_IT.toLowerCase()) return "a person says yes";
	return answer === "" && words !== "" ? "sent back with a wish" : "a person says no";
}

/** What only a person may send goes by its button alone. Words are what is to be changed first, and all else has it read anew. */
export function readSending(answer: string, words: string, isByOutsider: boolean): Event {
	if (answer.trim().toLowerCase() === SEND_IT.toLowerCase()) return "a person lets it go";
	if (answer === "" && words !== "" && !isByOutsider) return "sent back with a wish";
	return saysYes("stuck", answer) ? "a person says yes" : "a person says no";
}

/** Somebody may be writing on the card that asks to merge: while its work goes on, it stays for their words. */
export function takingBack(key: string, card: Card, to: State): Withdraw {
	const staysForWords = card === "merge" && !DONE.includes(to);
	return { type: "withdraw", key, ...(staysForWords ? { staysForWords } : {}) };
}

/** An agent goes by a stranger's text after a yes to it: words alone are none, also where others are asked about, too. */
export function asksAboutAStrangers(about: Case): boolean {
	return [about.item, ...namedOnItsCard(about)].some(({ isByOutsider }) => isByOutsider);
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
		merge: () => ({ text: askToMerge(about, name, repository), choices: [YES.merge, NO.merge] }),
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
		...(card === "stuck" && !asksAboutAStrangers(about) ? { wordsDecide: true } : {}),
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

/** What a card about stuck work says right behind its question. */
function ifStuck({ item, mendsMain }: Case, otherwise = "no agent tries again by itself"): string {
	const isMain = mendsMain || item.kind === "main";
	return `If you do nothing, ${isMain ? "nothing else is merged there until the default branch is green again" : otherwise}.`;
}

function askHowItGoesOn(about: Case, name: string, repository: string): Question {
	if (isAsidesCard(about.item)) return askAboutAllAside(about, name, repository);

	if (itIsOursAndChangesNothing(about)) return askToClose(pullOf(about), name, repository);

	return askAboutThisOne(about, name, repository);
}

function askAboutThisOne(about: Case, name: string, repository: string): Question {
	const { kind, note, secret, told } = about.item;
	const asks = about.item.unsent?.asks;
	if (asks) {
		const text = `${name} in ${repository} was read here and passed. If you do nothing, it stays on this machine. Only a person may send it to GitHub: ${asks}.`;
		return { text, choices: [SEND_IT, NO.stuck] };
	}

	if (nothingToDo(about) !== null) {
		const text = `Shall an agent look at ${name} in ${repository} again? ${ifStuck(about, "it stays open, and no agent works on it")} ${note} If that is so, close it on GitHub.`;
		return { text, choices: [NO.stuck, YES.stuck] };
	}

	const isForOwnerOnly = secret !== null || (kind === "pull" && itPassedAndTheOwnerKnows(about));
	if (!isForOwnerOnly)
		return {
			text: `${name} in ${repository} is stuck. Shall an agent try again? ${ifStuck(about)} ${note}`,
			choices: [YES.stuck, NO.stuck],
		};

	const { ours, author } = pullOf(about);
	const next = ours
		? "Shall an agent repair it? If you do nothing, it is neither repaired nor merged."
		: `It is @${author}'s to repair. Tell them in private. If you do nothing, its author doesn't learn of it from the factory.`;
	const start = `The review of ${name} found something that isn't on GitHub, since it may be a weakness.`;
	const all = [secret, told].filter((each) => each !== null).join("\n\n");
	return { text: `${start} ${next}\n\n${all}`, choices: [ours ? REPAIR_IT : TOLD_THE_AUTHOR, NO.stuck] };
}

const WHAT_STAYS = "Closing it leaves its issue or ticket open, and the factory doesn't go on with that by itself.";

function askToClose({ answers }: Pull, name: string, repository: string): Question {
	const last = answers.at(-1);
	const why = last === undefined ? [] : [`The last answer on it: ${shortened(visibleText(last.text).trim())}`];
	const what = `${name} in ${repository} changes nothing any more. Close it? If you do nothing, it stays open. ${WHAT_STAYS}`;
	return { text: [what, ...why].join("\n\n"), choices: [CLOSE_IT, NO.stuck] };
}

/** One card for all that stepped aside: each was tried again by itself, so only a person can know what else to do. */
function askAboutAllAside(about: Case, name: string, repository: string): Question {
	const { item } = about;
	if (about.mendsMain) return askAboutTheRepairOfMain(about, name, repository);
	if (itsRepairsAreOver(about)) return askAboutItsRepairs(about, name, repository);
	const others = namedOnItsCard(about).map(
		(each) => `- ${each.number === null ? nameOf(each) : `${nameOf(each)} “${each.title}”`}: ${each.whyAside}`,
	);
	const what =
		others.length === 0
			? `${name} in ${repository} is stuck.`
			: `${others.length + 1} pieces of work in ${repository} are stuck.`;
	const each = others.length === 0 ? [item.note] : [`- ${name}: ${item.note}`, ...others];
	const again =
		others.length === 0
			? `It was tried again ${timesOf(item)} by itself. Shall an agent try once more?`
			: "Each was tried again by itself, the last time in another way. Shall agents try all of them once more?";
	return { text: `${what} ${again} ${ifStuck(about)}\n\n${each.join("\n")}`, choices: [YES.stuck, NO.stuck] };
}

/** As much of what was written as leaves room for the rest of the card. */
const MOST_OF_A_TEXT = 800;

function shortened(text: string): string {
	return text.length <= MOST_OF_A_TEXT ? text : `${text.slice(0, MOST_OF_A_TEXT).toWellFormed()} […]`;
}

function askAboutItsRepairs(about: Case, name: string, repository: string): Question {
	const words = unansweredWords(pullOf(about)).map(
		({ author, text }) => `- @${author}: ${shortened(visibleText(text).trim())}`,
	);
	const why = words.length === 0 ? "its repairs are used up" : "no repair answered what was written on it";
	const ask = `${name} in ${repository} is stuck: ${why}. Shall an agent try again? ${ifStuck(about)}`;
	const text = [ask, about.item.note, ...words];
	return { text: text.join("\n\n"), choices: [YES.stuck, NO.stuck] };
}

function askAboutTheRepairOfMain(about: Case, name: string, repository: string): Question {
	const { base, answers } = pullOf(about);
	const last = answers.at(-1);
	const said = last === undefined ? [] : [`Its agent wrote: ${shortened(visibleText(last.text).trim())}`];
	const what = `The repair of ${base} in ${repository} is stuck: ${name}. Shall an agent try once more? ${ifStuck(about)}`;
	return { text: [what, about.item.note, ...said].join("\n\n"), choices: [YES.stuck, NO.stuck] };
}

/** The repair of a red default branch holds back what is finished anyway, another one only in a private repository. */
function ifNotMerged({ item, settings, isPublic, mendsMain }: Case, pull: Pull, repository: Repository): string {
	const isAsked = isEachAsked(settings, item);
	const isHolding = mendsMain || (!isPublic && isInLine(pull, repository) && isAsked);
	const asLong = settings.merge === "ask" || (isHolding && isAsked) ? "" : " as long as that reason stands";
	const behind = isHolding ? ", and what is finished in this repository waits behind it" : "";
	return `If you do nothing, it isn't merged${asLong}${behind}.`;
}

function askToMerge(about: Case, name: string, repository: Repository): string {
	const pull = pullOf(about);
	const checks = pull.checks === "green" ? "Its checks are green" : "No check has run on it";
	const { weakened, told, forPerson, sensitive, asks, rule } = about.item;
	const comments = strangersComments(pull).trim();
	const card = [
		`Merge ${name} into ${pull.base}? ${ifNotMerged(about, pull, repository)} ${checks}, and the review of ${pull.head.slice(0, 7)} passed.`,
		...whyUnchanged(about, pull),
		...(comments === "" ? [] : [`${comments} No agent reads such comments, and a merge passes them over.`]),
		...(sensitive.length === 0 ? [] : [secondLook(sensitive)]),
		...(rule === null ? [] : [newRule(rule)]),
		...(told === null ? [] : [`Told only to you: ${told}`]),
		...(forPerson === null ? [] : [`For you, since no commit can do it: ${forPerson}`]),
	].join("\n\n");
	const weaker = weakened.map((each) => saidIn(`- ${each}`, " "));
	const always = "This repository always asks before a merge.";
	const asked = asks.map((each) => saidIn(each === EVERY_MERGE ? always : each, "\n"));
	return withWhatGivesWay(card, weaker, asked);
}

/** Behind the first line break stands what an agent said, or what the change holds: a card may shorten that. */
function saidIn(text: string, joint: string) {
	const [sentence = "", ...rest] = text.split("\n");
	return { sentence, words: rest.length === 0 ? "" : `${joint}${rest.join("\n")}` };
}

type Said = ReturnType<typeof saidIn>;

/**
 * The weaker checks, and last the files that are always asked about: whoever wrote the change writes their lines, and what
 * is cut off a card is its end. The words of both get the room that is left, so that they push nothing off the card.
 */
function withWhatGivesWay(card: string, weaker: readonly Said[], asked: readonly Said[]): string {
	const written = (most: number) => {
		const list = weaker.map(({ sentence, words }) => `${sentence}${within(words, most)}`).join("\n");
		const why = "It touches its own checks or packages. The review gives a reason for each:";
		const passages = asked.map(({ sentence, words }) => `${sentence}${within(words, most) || (words && "\n…")}`);
		return [card, ...(list === "" ? [] : [`${why}\n${list}`]), ...passages].join("\n\n");
	};
	const lengths = [...weaker, ...asked].map(({ words }) => words.length);
	return written(mostOfEach(lengths, LONGEST - written(0).length));
}

/** The most that each of texts this long may keep for all to fit: what a short one leaves goes to the longer ones. */
function mostOfEach(lengths: readonly number[], room: number): number {
	let left = room;
	for (const [at, length] of lengths.toSorted((a, b) => a - b).entries()) {
		const share = Math.floor(left / (lengths.length - at));
		if (length > share) return share;
		left -= length;
	}
	return Number.POSITIVE_INFINITY;
}

/** Fewer characters than this say nothing. */
const LEAST = 30;

function within(words: string, most: number): string {
	if (words.length <= most) return words;
	return most < LEAST ? "" : `${words.slice(0, most - 1).toWellFormed()}…`;
}

/** Else the card would come back as it was: what the repair answered instead of a change. */
function whyUnchanged({ item }: Case, { head, answers }: Pull): readonly string[] {
	const why = answers.at(-1)?.text;
	const isAsItWas = item.sentBack === "unchanged" && item.repairedHead === head;
	return isAsItWas && why !== undefined ? [`Nothing was changed for what you wrote: ${visibleText(why).trim()}`] : [];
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
		`Dependabot updates packages of ${repository}. May an agent try ${name}? If you do nothing, it is neither tried nor merged. ` +
			"Trying it runs their new versions on the machine of the agents, also what they do while they are installed.",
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
		`${author} has no write access to ${repository}. May an agent ${work} ${name}? If you do nothing, no agent works on it. ` +
			"Your yes holds for this text and commit only.",
		...(hidesSomething(thing) ? ["It also holds something that isn't visible. No agent gets that."] : []),
		textForAgents(thing).trim() || "(no text)",
	].join("\n\n");
}
