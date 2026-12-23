// Reading the AI allowance from the place a person named in the settings: a web address or a file on Pi's machine that
// answers in one small form (README, "The AI allowance"). Nothing of what is there but names, shares and
// times goes any further, and what can't be read is said as that.

import { type Context, type EpochMs, epochOf, withAbortSignal } from "@earendil-works/pi-roam/v1";
import type { MachineHost } from "@earendil-works/pi-roam/v1/server/environments";
import type { Allowance, AllowanceProblem, Login } from "./contract.ts";

/** The most that is read; a longer answer isn't in the form. */
const LONGEST = 256 * 1024;

const PATIENCE_MS = 10_000;

/** The allowance as `from` tells it, read from `machine`. */
export async function readAllowance(
	machine: Pick<MachineHost, "env" | "fetch" | "home">,
	from: string,
	now: EpochMs,
	context: Context,
): Promise<Allowance> {
	const said = /^https?:/.test(from) ? await fetched(machine, from) : await written(machine, from, context);
	return typeof said === "string" ? allowanceIn(said, now) : { at: null, problem: said.problem, logins: [] };
}

type Unread = { readonly problem: AllowanceProblem };

async function fetched({ fetch }: Pick<MachineHost, "fetch">, from: string): Promise<string | Unread> {
	// biome-ignore lint/plugin: whatever it was, the place can't be reached, and the details say so.
	try {
		const answer = await fetch(from, { redirect: "error", signal: AbortSignal.timeout(PATIENCE_MS) });
		if (!answer.ok) {
			await answer.body?.cancel();
			return { problem: answer.status === 404 ? "missing" : "away" };
		}
		return (await atMost(answer)) ?? { problem: "form" };
	} catch {
		return { problem: "away" };
	}
}

/** The answer's text; `undefined`: it is longer than anything in the form. */
async function atMost(answer: Response): Promise<string | undefined> {
	const reader = answer.body?.pipeThrough(new TextDecoderStream()).getReader();
	let text = "";
	for (let part = await reader?.read(); part !== undefined && !part.done; part = await reader?.read()) {
		text += part.value;
		if (text.length <= LONGEST) continue;
		await reader?.cancel();
		return undefined;
	}
	return text;
}

async function written(
	{ env, home }: Pick<MachineHost, "env" | "home">,
	from: string,
	context: Context,
): Promise<string | Unread> {
	const hurried = withAbortSignal(AbortSignal.timeout(PATIENCE_MS), context);
	const named = from.startsWith("~/") ? `${home}/${from.slice(2)}` : from;
	// Where a link leads: what is asked of it below is asked of the file itself.
	const path = await env.canonicalPath(named, hurried);
	if (!path.ok) return { problem: path.error.code === "not_found" ? "missing" : "away" };
	const about = await env.fileInfo(path.value, hurried);
	// A pipe or a device may never end, and says nothing of its size.
	if (!about.ok || about.value.kind !== "file") return { problem: "away" };
	if (about.value.size > LONGEST) return { problem: "form" };
	const text = await env.readTextFile(path.value, hurried);
	return text.ok ? text.value : { problem: "away" };
}

/** The allowance `text` tells at `now`. */
export function allowanceIn(text: string, now: EpochMs): Allowance {
	const said = partsOf(parsed(text));
	const at = timeOf(said.generated_at);
	if (at === undefined || !Array.isArray(said.logins)) return { at: null, problem: "form", logins: [] };
	const logins = said.logins.map(partsOf).filter(({ disabled }) => disabled !== true);
	return { at, problem: null, logins: logins.flatMap((login) => loginIn(login, now)) };
}

const WINDOWS = ["five_hour", "seven_day"] as const;

type Window = { readonly left: number; readonly backAt: EpochMs; readonly seenAt: EpochMs };

/** One sign-in; nothing when it has no name or was never seen. */
function loginIn({ label, models }: Parts, now: EpochMs): readonly Login[] {
	if (typeof label !== "string" || label === "") return [];
	const seen = Object.values(partsOf(models)).map(partsOf);
	// Each model tells what the provider said when it was last used, about the same windows: the newest word counts.
	const newest = WINDOWS.flatMap((name) => {
		const told = seen.flatMap((model) => windowIn(partsOf(model[name]), timeOf(model.observed_at), now));
		return told.sort((a, b) => b.seenAt - a.seenAt).slice(0, 1);
	});
	const seenAt = newest.map((window) => window.seenAt).sort((a, b) => b - a)[0];
	if (seenAt === undefined) return [];
	const [fullest] = newest.filter(({ backAt }) => backAt > now).sort((a, b) => a.left - b.left);
	return [{ name: label.slice(0, 100), left: fullest?.left ?? null, backAt: fullest?.backAt ?? null, seenAt }];
}

/** A window begins anew within days: a time further away is a mistake, and may be none that a page can write. */
const FARTHEST_MS = 366 * 86_400_000;

function windowIn({ utilization, reset }: Parts, seenAt: EpochMs | undefined, now: EpochMs): readonly Window[] {
	if (seenAt === undefined || typeof utilization !== "number" || typeof reset !== "number") return [];
	if (Math.abs(reset * 1000 - now) > FARTHEST_MS) return [];
	const used = Math.min(1, Math.max(0, utilization));
	return [{ left: Math.round((1 - used) * 1000) / 1000, backAt: epochOf(Math.round(reset * 1000)), seenAt }];
}

type Parts = Readonly<Record<string, unknown>>;

/** `value`'s fields; none when it has none. */
function partsOf(value: unknown): Parts {
	return typeof value === "object" && value !== null ? { ...value } : {};
}

function parsed(text: string): unknown {
	// biome-ignore lint/plugin: what is no JSON isn't in the form, and the details say so.
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
}

function timeOf(value: unknown): EpochMs | undefined {
	const at = typeof value === "string" ? Date.parse(value) : Number.NaN;
	return Number.isFinite(at) ? epochOf(at) : undefined;
}
