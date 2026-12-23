// Reading the AI allowance from the file that tells it, in one small form (README, "The AI allowance"). Nothing of what is there but names, shares and
// times goes any further, and what can't be read is said as that.

import { type Context, type EpochMs, epochOf, withAbortSignal } from "@earendil-works/pi-roam/v1";
import type { MachineHost } from "@earendil-works/pi-roam/v1/server/environments";
import { fieldsOf, objectIn } from "../shared/json.ts";
import type { Allowance, AllowanceProblem, Login } from "./contract.ts";

/** The most that is read; a longer answer isn't in the form. */
const LONGEST = 256 * 1024;

const PATIENCE_MS = 10_000;

/** The allowance as `allowance/usage.json` tells it, in the folder on `machine` where Pi keeps its uploads; `null`: no file. */
export async function readAllowance(
	{ env, uploads }: Pick<MachineHost, "env" | "uploads">,
	now: EpochMs,
	context: Context,
): Promise<Allowance | null> {
	const hurried = withAbortSignal(AbortSignal.timeout(PATIENCE_MS), context);
	const unread = (problem: AllowanceProblem): Allowance => ({ at: null, problem, logins: [] });
	const named = await env.joinPath([uploads, "..", "allowance", "usage.json"], hurried);
	// Where a link leads: what is asked of it below is asked of the file itself.
	const path = named.ok ? await env.canonicalPath(named.value, hurried) : named;
	if (!path.ok) return path.error.code === "not_found" ? null : unread("away");
	const about = await env.fileInfo(path.value, hurried);
	// A pipe or a device may never end, and says nothing of its size.
	if (!about.ok || about.value.kind !== "file") return unread("away");
	if (about.value.size > LONGEST) return unread("form");
	const text = await env.readTextFile(path.value, hurried);
	return text.ok ? allowanceIn(text.value, now) : unread("away");
}

/** The allowance `text` tells at `now`. */
export function allowanceIn(text: string, now: EpochMs): Allowance {
	const said = objectIn(text);
	const at = timeOf(said.generated_at);
	if (at === undefined || !Array.isArray(said.logins)) return { at: null, problem: "form", logins: [] };
	const logins = said.logins.map(fieldsOf).filter(({ disabled }) => disabled !== true);
	return { at, problem: null, logins: logins.flatMap((login) => loginIn(login, now)) };
}

const WINDOWS = ["five_hour", "seven_day"] as const;

type Window = { readonly left: number; readonly backAt: EpochMs; readonly seenAt: EpochMs };

/** One sign-in; nothing when it has no name or was never seen. */
function loginIn({ label, models }: Fields, now: EpochMs): readonly Login[] {
	if (typeof label !== "string" || label === "") return [];
	const seen = Object.values(fieldsOf(models)).map(fieldsOf);
	// Each model tells what the provider said when it was last used, about the same windows: the newest word counts.
	const newest = WINDOWS.flatMap((name) => {
		const told = seen.flatMap((model) => windowIn(fieldsOf(model[name]), timeOf(model.observed_at), now));
		return told.sort((a, b) => b.seenAt - a.seenAt).slice(0, 1);
	});
	const seenAt = newest.map((window) => window.seenAt).sort((a, b) => b - a)[0];
	if (seenAt === undefined) return [];
	const [fullest] = newest.filter(({ backAt }) => backAt > now).sort((a, b) => a.left - b.left);
	return [{ name: label.slice(0, 100), left: fullest?.left ?? null, backAt: fullest?.backAt ?? null, seenAt }];
}

/** A window begins anew within days: a time further away is a mistake, and may be none that a page can write. */
const FARTHEST_MS = 366 * 86_400_000;

function windowIn({ utilization, reset }: Fields, seenAt: EpochMs | undefined, now: EpochMs): readonly Window[] {
	if (seenAt === undefined || typeof utilization !== "number" || typeof reset !== "number") return [];
	if (Math.abs(reset * 1000 - now) > FARTHEST_MS) return [];
	const used = Math.min(1, Math.max(0, utilization));
	return [{ left: Math.round((1 - used) * 1000) / 1000, backAt: epochOf(Math.round(reset * 1000)), seenAt }];
}

type Fields = ReturnType<typeof fieldsOf>;

function timeOf(value: unknown): EpochMs | undefined {
	const at = typeof value === "string" ? Date.parse(value) : Number.NaN;
	return Number.isFinite(at) ? epochOf(at) : undefined;
}
