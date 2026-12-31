// How long one shell command of a session may take. An agent waits for its own command, and one that never ends holds a
// place for good: told to give each a time limit, some still gave none, and tests ran for hours; others waited for
// GitHub's checks, which the factory does itself. The shell tool ends a command by its `timeout`, but has none by itself.

import { hook, ToolTask } from "@earendil-works/pi-roam/v1/worker";

const MINUTE = 60;
/** Where neither the call nor the command names a limit. */
const USUAL = 15 * MINUTE;
/** The longest real work so far took 28 minutes, and a busy machine needs longer. */
const MOST = 45 * MINUTE;

const DONT_WAIT =
	"This command was not run: it waits for GitHub. Don't wait for the checks there: the factory does, and what turns red " +
	"comes back to an agent. If your work is done and tested, hand it in. If the command does something else, too, run that " +
	"by itself.";

/** The hook that gives every shell command an end, and refuses one that waits for GitHub. */
export const timeLimitHook = hook(ToolTask, {
	beforeTool: async ({ name, arguments: given }) => {
		const { command, timeout } = given;
		if (name !== "bash" || typeof command !== "string") return undefined;
		if (waitsForGitHub(command)) return { block: DONT_WAIT };
		const limit = limitFor(command, timeout);
		return limit === timeout ? undefined : { arguments: { ...given, timeout: limit } };
	},
	afterTool: async ({ name, arguments: { timeout } }, result) => {
		const ended = `timed out after ${timeout} seconds`;
		if (name !== "bash" || !result.diagnostics?.some(({ message }) => message.includes(ended))) return undefined;
		const diagnostics = result.diagnostics.map((each) =>
			each.message.includes(ended) ? { ...each, message: `${each.message}. ${endedBy(Number(timeout))}` } : each,
		);
		return { ...result, diagnostics };
	},
});

/**
 * In seconds. The limits written into the command count where the call has none, all together since they mostly stand one
 * after the other: or the two would work against each other.
 */
export function limitFor(command: string, timeout: unknown): number {
	const isGiven = typeof timeout === "number" && timeout > 0;
	const written = [...command.matchAll(/(?<![\w-])timeout\s+(?:-[ks]\s+\S+\s+|-\S+\s+)*(\d+)([smh]?)(?![\w.])/g)].map(
		secondsOf,
	);
	return Math.min(MOST, isGiven ? timeout : Math.max(USUAL, sumOf(written)));
}

export function endedBy(limit: number): string {
	const minutes = Math.round(limit / MINUTE);
	return limit >= MOST
		? `The factory ends a command after ${minutes} minutes at most. Do it in smaller parts.`
		: `That was a limit of ${limit} seconds. For work that needs longer give the call a \`timeout\` of up to ${MOST} seconds.`;
}

const GITHUB = /[\s(`]gh\s|api\.github\.com/;
/** gh's own way of watching, a loop with a pause in it, or a pause of 100 seconds and more before the question. */
const WAITS = [
	/[\s(`]gh\s[^\n;|&]*\s["']?--watch\b/,
	/[\s(`]gh\s+run\s+watch\b/,
	/\swatch\s[^\n;|&]*\sgh\s/,
	/\b(?:while|until|for)\b[\s\S]*\bsleep\s+["']?[\d$][\s\S]*\bdone\b/,
	/\bsleep\s+(?:\d{3,}s?|(?:[2-9]|\d\d+)m|\d+h)\b[\s\S]*(?:[\s(`]gh\s|api\.github\.com)/,
];

/** Whether `command` waits for GitHub. A script of its own that does so goes through: its time limit ends that. */
export function waitsForGitHub(command: string): boolean {
	// What is only written into a file is not run.
	const text = ` ${command.replace(/\\\n/g, " ").replace(/<<-?\s*(["']?)(\w+)\1[^\n]*\n[\s\S]*?\n\s*\2(?!\w)/g, "")} `;
	return GITHUB.test(text) && WAITS.some((waits) => waits.test(text));
}

const UNITS: Readonly<Record<string, number>> = { m: MINUTE, h: 60 * MINUTE };

function secondsOf([, digits, unit = ""]: readonly string[]): number {
	return Number(digits) * (UNITS[unit] ?? 1);
}

function sumOf(all: readonly number[]): number {
	return all.reduce((sum, each) => sum + each, 0);
}
