// What a loop's session may not do in its shell: read issues and pull requests, or the code of a stranger's pull request.
// `github-texts.ts` gives it those without the words of strangers, and a session that follows its work goes there. This
// stops the ways it would take otherwise. It is no lock: who is set on it hides a command from any search.

/** What the GitHub CLI may be asked: what writes and prints no more than a link, and what only maintainers write. */
const OPEN: Readonly<Record<string, RegExp>> = {
	auth: /^status$/,
	help: /^/,
	issue: /^(create|comment|close|reopen|edit|pin|unpin|lock|unlock)$/,
	label: /^/,
	pr: /^(create|comment|close|reopen|edit|merge|ready|review)$/,
	release: /^/,
	repo: /^(view|clone|list|set-default)$/,
	version: /^/,
};

/** What else it can be asked today: named, to know a call of it in the middle of other words. */
const CLOSED = /^(alias|api|browse|co|discussion|ext|extension|gist|project|run|search|status|workflow)$/;

/** Its options that take a word of their own. */
const WITH_A_WORD = /^(-R|--repo|--hostname)$/;

/** Pages and files of GitHub's own that show what anybody wrote. Releases are written by who may write there. */
const PAGES = [
	/\bapi\.github\.com\/(?!repos\/[\w.-]+\/[\w.-]+\/(releases|tags)\b)/i,
	/\bgithub\.com\/(search|issues|pulls|notifications|discussions)(?![\w.-]|\/[\w.-]+\/)/i,
	/\bgithub\.com\/[\w.-]+\/[\w.-]+\/(issues|pulls?|discussions|labels|milestones?|projects)\b/i,
	/\bpatch-diff\.githubusercontent\.com\b/i,
	// The commits of a pull request, also one from a fork.
	/\brefs\/(pull\b|\*)|\bpull\/(\d+|\*)\/(head|merge)\b/i,
];

/** Whether `command` would read them. */
export function readsStrangers(command: string): boolean {
	// A line that goes on in the next one is one line; quotes and backslashes within a word are none to a shell.
	const plain = withoutWritten(command.replaceAll("\\\n", " ")).replaceAll(/["'\\]/g, "");
	return PAGES.some((page) => page.test(plain)) || begun(plain).some(isNotOpen) || amid(plain).some(isKnownAndNotOpen);
}

const QUOTED = "'[^']*'|\"(?:[^\"\\\\$`]|\\\\.)*\"";

/** A text for an issue, a pull request or a commit, in quotes that run nothing. */
const WORDS = new RegExp(`(\\s(?:--body|--title|--message|--notes|-b|-t|-[a-z]*m|-n))[ =]?(?:${QUOTED})`, "g");

/** The same written into a file first, or given on the standard input. */
const PRINTED = new RegExp(`((?:^|[\\n;&])\\s*(?:echo|printf)\\s+(?:-\\w+\\s+)*)(?:${QUOTED})(?=\\s*(?:>|$|\\n))`, "g");
const HERE = /((?:^|[\n;&])\s*(?:cat|tee|gh)\b[^\n|]*<<-?\s*)(['"]?)(\w+)\2([^\n|]*)\n([\s\S]*?)\n\s*\3(?=\n|$)/g;

/**
 * `command` without what it only writes down: an address in there is no page that is read. A text in which the shell
 * would run something stays.
 */
function withoutWritten(command: string): string {
	const rest = command
		.replaceAll(HERE, (all, ...[begin, quote, , after, text = ""]: string[]) =>
			quote === "" && /\$\(|`/.test(text) ? all : `${begin}${after}\n`,
		)
		.replaceAll(PRINTED, "$1");
	return /\bgh\s+(-\S+\s+(\S+\/\S+\s+)?)*(issue|pr|release)\s|\bgit\s.*\b(commit|tag)\b/.test(rest)
		? rest.replaceAll(WORDS, "$1")
		: rest;
}

/** What may stand before a command. */
const BEFORE =
	"(?:(?:!|[A-Za-z_]\\w*=\\S*|command|do|elif|else|env|exec|if|nice|nohup|sudo|then|time|timeout|until|while|xargs|-\\S+|\\d+[smh]?)\\s+)*";
const BEGUN = new RegExp(
	`(?:^|[\\n;&|({\`])\\s*${BEFORE}(?:[\\w.~/-]*/)?gh((?:\\s[^\\n;&|()\`]*)?)(?=$|[\\n;&|()\`])`,
	"g",
);

/** The words after each `gh` that is a command, up to where another command may begin within them. */
function begun(text: string): readonly Words[] {
	return [...text.matchAll(BEGUN)].map(([, rest = ""]) => namedIn(rest));
}

/** Those after each that stands amid other words, such as in a script on the standard input. */
function amid(text: string): readonly Words[] {
	return [...text.matchAll(/(?:^|[\s=/[(,])gh[\s,]+([^\n;&|()`]*)/g)].map(([, rest = ""]) => namedIn(rest));
}

type Words = readonly string[];

/** The words that say what is asked, without the options. */
function namedIn(rest: string): Words {
	const words = rest.split(/[\s,\]]+/).filter((word) => word !== "");
	return words.filter((word, at) => !(word.startsWith("-") || WITH_A_WORD.test(words[at - 1] ?? "")));
}

/** Closed is all that isn't named above, such as what a newer `gh` brings. Without a word it only prints its help. */
function isNotOpen([area, act = ""]: Words): boolean {
	return area !== undefined && !(OPEN[area]?.test(act) ?? false);
}

function isKnownAndNotOpen(words: Words): boolean {
	const [area = ""] = words;
	return (Object.hasOwn(OPEN, area) || CLOSED.test(area)) && isNotOpen(words);
}
