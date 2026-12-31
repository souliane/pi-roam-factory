// How long one shell command of a session may take. An agent waits for its own command, and one that never ends holds a
// place for good: told to give each a time limit, some still gave none, and tests ran for hours; others waited for
// GitHub's checks, which the factory does itself. The shell tool ends a command by its `timeout`, but has none by itself.

import { hook, ToolTask } from "@earendil-works/pi-roam/v1/worker";
import { bare } from "../shared/fence/processors.ts";

const MINUTE = 60;
/** Where neither the call nor the command names a limit. */
const USUAL = 15 * MINUTE;
/** The longest real work so far took 28 minutes, and a busy machine needs longer. */
const MOST = 45 * MINUTE;
/** A single pause up to here isn't waiting: GitHub needs a moment after a push. */
const SHORT_PAUSE = MINUTE;

const DONT_WAIT =
	"This command was not run: it waits for GitHub. Don't wait for the checks there: the factory does, and what turns red " +
	"comes back to an agent. If your work is done and tested, hand it in. If the command does something else, too, run that " +
	"by itself.";

/** The hook that gives every shell command an end, and refuses one that waits for GitHub. */
export const timeLimitHook = hook(ToolTask, {
	beforeTool: async ({ name, arguments: given }) => {
		const { command, timeout } = given;
		if (name !== "bash" || typeof command !== "string") return undefined;
		if (waitsForGitHub(bare(command))) return { block: DONT_WAIT };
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

const GH = String.raw`(?<![\w./-])gh(?![\w-])|api\.github\.com`;
const ASKS_GITHUB = new RegExp(GH);
const WATCHES = [
	new RegExp(String.raw`(?:${GH})[^\n;|&]*\s["']?--watch\b`),
	new RegExp(String.raw`(?:${GH})\s+run\s+watch\b`),
	new RegExp(String.raw`(?<![\w-])watch\s[^\n;|&]*(?:${GH})`),
];
const PAUSES = /(?<![\w.-])sleep\s+["']?[\d$]/;
/**
 * Whether `command` asks GitHub again and again until something is there, or sleeps before it asks. A script of its own
 * that does so goes through: its time limit ends that.
 */
export function waitsForGitHub(command: string): boolean {
	const text = withoutTexts(command.replace(/\\\n/g, " "));
	if (!ASKS_GITHUB.test(text)) return false;
	if (WATCHES.some((watches) => watches.test(text)) || loopsOf(text).some(isAWait)) return true;
	return sumOf(pausesBeforeGitHub(text)) > SHORT_PAUSE;
}

/** What is only written somewhere or looked for, and not run. */
function withoutTexts(command: string): string {
	return command
		.replace(/(?<![\w-])(?:cat|tee)\b[^\n|]*<<-?\s*(["']?)(\w+)\1[^\n|]*\n[\s\S]*?\n\s*\2(?!\w)/g, "")
		.replace(/(?<![\w-])(?:echo|printf|grep|rg)\s(?:'[^']*'|"[^"$`]*"|[^\n;|&"'$`])*/g, " ");
}

/** What may stand between a pause and the question it is for. Anything else is work, and the pause is that work's. */
const IN_BETWEEN = /^(?:(?:git\s+(?:fetch|pull|status|log)|date|cd|echo|true|sleep|:)(?![\w-])|(?:\w+=)?[$\d]*$)/;
const ASKS_FIRST = new RegExp(
	String.raw`^(?:\w+=\S*\s+|timeout\s+(?:-\S+\s+)*\S+\s+)*(?:${GH})|^curl\s.*api\.github\.com`,
);

/** The seconds of each pause that ends in a question to GitHub. */
function pausesBeforeGitHub(text: string): readonly number[] {
	const commands = text.split(/[;&|\n(){}'"]+/).map((each) => each.trim());
	return commands.flatMap((each, at) => {
		const pause = /^sleep\s+(\d+)([smh]?)$/.exec(each);
		const next = commands.slice(at + 1).find((later) => !IN_BETWEEN.test(later));
		return pause !== null && next !== undefined && ASKS_FIRST.test(next) ? [secondsOf(pause)] : [];
	});
}

type Loop = { readonly head: string; readonly body: string };

/** Going through what GitHub answered is no waiting; asking until it answers something else is. */
function isAWait({ head, body }: Loop): boolean {
	const asks = ASKS_GITHUB.test(head) || ASKS_GITHUB.test(body);
	const isUntil = /^(?:while|until)/.test(head) && !/^while\s+(?:IFS=\S*\s+)?read\b/.test(head);
	return asks && (PAUSES.test(head) || PAUSES.test(body) || (isUntil && ASKS_GITHUB.test(head)));
}

/** Each loop of a shell command, with those inside it. */
function loopsOf(text: string): readonly Loop[] {
	const loops: Loop[] = [];
	const open: { readonly from: number; body?: number }[] = [];
	for (const { 0: word, index } of text.matchAll(/(?<![\w./$-])(while|until|for|do|done)(?![\w./=-])/g)) {
		const last = open.at(-1);
		if (word === "do" && last !== undefined) last.body ??= index;
		else if (word === "done") loops.push(...endOf(text, open.pop(), index));
		else if (word !== "do") open.push({ from: index });
	}
	return loops;
}

function endOf(text: string, loop: { readonly from: number; readonly body?: number } | undefined, end: number): Loop[] {
	if (loop?.body === undefined) return [];
	return [{ head: text.slice(loop.from, loop.body), body: text.slice(loop.body, end) }];
}

const UNITS: Readonly<Record<string, number>> = { m: MINUTE, h: 60 * MINUTE };

function secondsOf([, digits, unit = ""]: readonly string[]): number {
	return Number(digits) * (UNITS[unit] ?? 1);
}

function sumOf(all: readonly number[]): number {
	return all.reduce((sum, each) => sum + each, 0);
}
