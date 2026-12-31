// A shell that only shows: for a session that answers a question and has no part in the work whose folder it reads. It is a
// list of what is open. Anything a shell itself understands is closed, so that one command stays one.

import { hook, ToolTask } from "@earendil-works/pi-roam/v1/worker";
import { bare } from "../shared/fence/processors.ts";

const SHOWS = /^\s*(ls|git (grep|ls-files|log|show|diff))(\s|$)/;
/** What a shell would make more of than words: another command, a file to write, a value. */
const MORE = /[;&|<>$`\\\n\r(){}!#]/;
/** What has git write a file, start a program or read outside the repository. Git takes the beginning of a long name for the whole. */
const ACTS = /(^|\s)(--o(?!neline(\s|$))|--ext|--textc|--no-i|-[a-zA-Z]*O)/;

const CLOSED =
	"This shell only shows: `ls`, `git grep`, `git ls-files`, `git log`, `git show` or `git diff`, one command at a time, " +
	"without pipes, redirections or variables. You change nothing here.";

/** Whether `command` does nothing but show. */
export function onlyShows(command: string): boolean {
	// A shell takes the quotes away before git sees the word.
	const asGitGetsIt = command.replace(/['"]/g, "");
	return SHOWS.test(command) && !MORE.test(command) && !ACTS.test(asGitGetsIt);
}

export const readOnlyHook = hook(ToolTask, {
	beforeTool: async ({ name, arguments: { command } }) =>
		name === "bash" && !(typeof command === "string" && onlyShows(bare(command))) ? { block: CLOSED } : undefined,
});
