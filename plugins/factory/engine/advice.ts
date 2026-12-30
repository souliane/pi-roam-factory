// Who answers a question of an agent at work: another agent that has no part in it, or a person. The program decides that,
// and in doubt it is a person. The other agent may answer how something is built, tested, named or arranged inside this
// repository, and what the product does where a text says it. The program looks for the words of that text itself, so two
// agents can't agree on what nobody wrote.

import { git } from "./gh.ts";
import { visibleText } from "./marks.ts";
import type { RunProgram } from "./run.ts";

/** What a question is about, as the one who asks says it. Only the first two may go to an agent. */
export const ABOUT = [
	"how it is built",
	"what the product does",
	"money",
	"access",
	"other people",
	"deleting or publishing",
	"who is asked or what runs by itself",
] as const;
export type About = (typeof ABOUT)[number];

/** What settles a question, as the one that answers says it. */
export const SETTLED_BY = ["how it is built here", "a written text says it", "only a person can"] as const;
export type SettledBy = (typeof SETTLED_BY)[number];

/** Another agent answers so many for one piece of work: whoever needs a third has work that a person should look at. */
export const MOST_ANSWERED = 2;

/** One sign is missed easily, as the key was that got out: so the words are looked at, too. */
const TELLING: readonly (readonly [what: string, ...signs: readonly RegExp[]])[] = [
	[
		"spending money",
		/\b(may|can|could|shall|should|will|would|must) (you|i|we) (\w+ )?(buy|purchase|rent|subscribe|upgrade)\b/i,
		/\b(budgets?|billing|top(s|ped|ping)?[- ]up)\b/i,
		/\b(larger|bigger|paid) (\w+ )?(plans?|accounts?)\b/i,
	],
	[
		"a new package",
		/\b(new|another|extra) (packages?|dependency|dependencies|library|libraries)\b/i,
		/\b(add(s|ed|ing)?|install(s|ed|ing)?|(brings?|bringing|brought) in) (\S+ ){0,3}\S*\b(packages?|dependency|dependencies|library|libraries)\b/i,
	],
	[
		"deleting something",
		/\b((delete|erase|wipe|purge|truncate)[sd]?|deleting|deletion|erasing|wiping|purging|truncating|overwrit(es?|ing|ten))\b/i,
		/\bdrop(s|ped|ping)? (\w+ ){0,3}(tables?|databases?|columns?|schemas?|rows?|index(es)?)\b/i,
		/\b(remove[sd]?|removing) (.* )?(rows?|records?|entries|data|for good|permanently|for ever)\b/i,
	],
	[
		"publishing something",
		/\b(publish\w*|deploy\w*|release[sd]?|releasing)\b/i,
		/\b(public|visible) to (all|any|every)/i,
		/\bmake (it )?public\b/i,
	],
	[
		"access",
		/\b(passwords?|passphrases?|keys?|tokens?|secrets?|credentials?|permissions?|sign(ed|ing|s)?[- ]?in|log[- ]?ins?)\b/i,
	],
	[
		"other people",
		/\b(sen[dt]\w* (it |them |this |an? \w+ )?to|notify|notifies|notified|notifying)\b/i,
		/\be-?mail\w* (them|him|her|customers?|users?)\b/i,
	],
	["what runs by itself", /(^|[^\w])\.(github|factory)\b/i, /\bcodeowners\b/i, /\bcron\b/i],
	[
		"checking less",
		/\b(turn(s|ed|ing)?|switch(es|ed|ing)?) (\w+ ){0,6}off\b/i,
		/\b(disable[sd]?|disabling)\b/i,
		/\bskip(s|ped|ping)? (\w+ ){0,3}(tests?|checks?)\b/i,
	],
	["a merge", /\b(will|may|can|shall|should) (you|i|we) (please )?merge\b/i],
];

/** What GitHub or a machine runs by itself, and what says who is asked. */
const RULES = /(^|\/)(\.github|\.factory)(\/|$)|(^|\/)codeowners$/i;

export type Question = { readonly about: About; readonly text: string };

/** Why a person answers it, as the end of a sentence; `null`: another agent may. `answered`: how many of its work were. */
export function whyAPersonAnswers(
	{ about, text }: Question,
	{ touched, answered }: { readonly touched: readonly string[]; readonly answered: number },
): string | null {
	if (about !== "how it is built" && about !== "what the product does") return `it is about this: ${about}`;
	const told = TELLING.find(([, ...signs]) => signs.some((sign) => sign.test(text)));
	if (told !== undefined) return `it speaks of ${told[0]}`;
	const [rule] = touched;
	if (rule !== undefined) return `the change touches ${rule}, which a person looks at`;
	return answered >= MOST_ANSWERED ? `${MOST_ANSWERED} questions of this work were answered already` : null;
}

/**
 * Whether what another agent says may be taken. `isFound`: the words it handed in stand where it said. What the code does
 * is no rule for what the product does.
 */
export function mayBeTaken(about: About, by: SettledBy, isFound: boolean): boolean {
	if (by === "a written text says it") return isFound;
	return by === "how it is built here" && about === "how it is built";
}

/** The files of the change in `folder`, committed or not, that run by themselves or say who is asked. */
export async function rulesTouched(run: RunProgram, folder: string, base: string): Promise<readonly string[]> {
	const from = (await git(run, folder, "merge-base", `refs/remotes/origin/${base}`, "HEAD")).trim();
	const changed = await git(run, folder, "diff", "--name-only", "--no-renames", "-z", from, "--");
	const fresh = await git(run, folder, "ls-files", "--others", "--exclude-standard", "-z");
	return [...new Set(`${changed}${fresh}`.split("\0").filter((name) => RULES.test(name)))];
}

/** The files that are rules of a repository: no code and no test. */
const RULE_FILE = /^(agents\.md|contributing\.md|readme(\.(md|rst|txt))?|docs\/.+\.(md|mdx|rst|txt|adoc))$/i;

/**
 * A rule file as it stands on the branch the work goes to, never as the folder of the work has it: else an agent could
 * write itself a rule. `null`: the file is no rule.
 */
export async function ruleText(run: RunProgram, folder: string, base: string, file: string): Promise<string | null> {
	return RULE_FILE.test(file) ? git(run, folder, "show", `refs/remotes/origin/${base}:${file}`) : null;
}

/**
 * Whether `words` are whole sentences or lines of one of `texts`, since a few letters stand everywhere. Four words at
 * least, since a heading such as “Money” is a line too and says nothing. Spaces, line ends, a final full stop and what a
 * text hides don't count.
 */
export function isWrittenIn(words: string, texts: readonly string[]): boolean {
	const wanted = sentencesIn(words).join(" ");
	if (wanted.split(" ").filter((word) => /[\p{L}\p{N}]/u.test(word)).length < 4) return false;
	const spaced = wanted.replace(/[.[\]{}()*+?^$|\\]/g, "\\$&").replaceAll(" ", "[ \n]");
	const whole = new RegExp(`^${spaced}$`, "m");
	return texts.some((text) => whole.test(sentencesIn(text).join("\n")));
}

/** Where a line begins that isn't the rest of the one before: after a blank one, at a list, a heading or a table. */
const BREAKS = /\n[ \t]*\n|\n(?=[ \t]*(?:[-*+] |\d+[.)] |#{1,6} |\|))|(?<=^[ \t]*(?:#{1,6} |\|).*)\n/m;
/** What makes a line one of a list or a heading, and is none of its words. */
const MARKER = /^\s*(?:(?:[-*+]|\d+[.)]|#{1,6}) +(?:\[[ x]\] +)?)?/i;
/** Between two sentences. A small letter goes on with the one before, as after “e.g.”. */
const BETWEEN = /(?<=[.!?]["'”’)\]*_`]*) (?=[^\p{Ll}])/u;

function sentencesIn(text: string): readonly string[] {
	return visibleText(text)
		.replace(/\r\n?/g, "\n")
		.replace(/^[ \t]*>[ \t]?/gm, "")
		.split(BREAKS)
		.flatMap((block) => block.replace(MARKER, "").replace(/\s+/g, " ").trim().split(BETWEEN))
		.map((sentence) => sentence.replace(/\.$/, ""))
		.filter((sentence) => sentence !== "");
}
