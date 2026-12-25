// Who answers a question of an agent at work: another agent that has no part in it, or a person. The program decides that,
// and in doubt it is a person. The other agent may answer how something is built, tested, named or arranged inside this
// repository, and nothing else.

import { git } from "./gh.ts";
import { marksIn } from "./look-twice.ts";
import type { RunProgram } from "./run.ts";
import { LOOK_TWICE, sensitiveIn } from "./sensitive.ts";
import { Trouble } from "./trouble.ts";
import type { ChangedFile } from "./weakened.ts";

/** What a question is about, as the one who asks says it. Only the first may go to an agent. */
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

/** Another agent answers so many for one piece of work: whoever needs a third has work that a person should look at. */
export const MOST_ANSWERED = 2;

/** One sign is missed easily, as the key was that got out: so the words are looked at, too. */
const TELLING: readonly (readonly [what: string, ...signs: readonly RegExp[]])[] = [
	["money", /\b(pay\w*|paid|prices?|fees?|costs?|invoices?|refunds?)\b/i],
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
	if (about !== "how it is built") return `it is about this: ${about}`;
	const told = TELLING.find(([, ...signs]) => signs.some((sign) => sign.test(text)));
	if (told !== undefined) return `it speaks of ${told[0]}`;
	const [rule] = touched;
	if (rule !== undefined) return `the change touches ${rule}, which a person looks at`;
	return answered >= MOST_ANSWERED ? `${MOST_ANSWERED} questions of this work were answered already` : null;
}

/** The files of the change in `folder`, committed or not, that decide who is asked or that the repository marked. */
export async function rulesTouched(run: RunProgram, folder: string, base: string): Promise<readonly string[]> {
	const from = (await git(run, folder, "merge-base", `refs/remotes/origin/${base}`, "HEAD")).trim();
	const changed = await git(run, folder, "diff", "--name-only", "--no-renames", "-z", from, "--");
	const fresh = await git(run, folder, "ls-files", "--others", "--exclude-standard", "-z");
	const names = `${changed}${fresh}`.split("\0").filter(Boolean);
	const marked = sensitiveIn(names.map(asChanged), await marksOf(run, folder, base));
	return [...new Set([...names.filter((name) => RULES.test(name)), ...marked])];
}

async function marksOf(run: RunProgram, folder: string, base: string): Promise<readonly string[]> {
	const at = `refs/remotes/origin/${base}`;
	const listed = await git(run, folder, "ls-tree", "--name-only", at, "--", LOOK_TWICE);
	if (listed.trim() === "") return [];
	try {
		return marksIn(Buffer.from(await git(run, folder, "show", `${at}:${LOOK_TWICE}`))).patterns;
	} catch (error) {
		if (!(error instanceof Trouble)) throw error;
		return ["*"];
	}
}

function asChanged(name: string): ChangedFile {
	return { name, status: "modified", previousName: null, changes: 0, patch: null };
}
