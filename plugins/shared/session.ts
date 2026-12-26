// A session made by a plugin: made in the name of a person, named, and spoken to. Every step can run again after a restart:
// what is done already is found, never done twice. Watching it is `session-watch.ts`.

import {
	type Ctx,
	type PersonId,
	type PiRoamPrincipal,
	type PluginName,
	RolePlaces,
	type SessionId,
	sessionOf,
	until,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { makeWorkspace, type ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { asPerson } from "./as-person.ts";
import { isClosed, letDown } from "./fence/close.ts";

/** Who speaks to the session, as its transcript names it. */
export type Speaker = { readonly plugin: PluginName; readonly name: string };

/** A session to make: `location` left out, it works where a new session there starts. */
export type NewSession = {
	readonly person: PersonId;
	readonly workspace: WorkspaceId;
	readonly title: string;
	readonly location: { readonly machine: MachineId; readonly folder: string } | null;
	readonly model: { readonly provider: string; readonly model: string; readonly thinking: string } | null;
	/** The run it is for: it finds its session by it after a crash. */
	readonly run: string;
};

/**
 * Makes a session as the person it works for, or finds the one that was made for this run. Pi takes no key for a session,
 * so its name carries the run until somebody has written down which session it is (`giveName`).
 */
export async function makeSession(
	host: ServerRuntime["host"],
	{ person, workspace, title, location, model, run }: NewSession,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<SessionId> {
	const input = {
		...(location === null ? {} : { location: { kind: "folder", location } as const }),
		// biome-ignore lint/nursery/noUnsafeTypeAssertion: stored as the wire checked it; a column names no bounds.
		...(model === null ? {} : { model: model as ModelChoice }),
	};
	// A closed place offers a model or a machine only once that was let down.
	if (await isClosed(workspace, ctx)) await letDown(workspace, location === null ? [] : [location.machine], ctx);
	return asPerson(
		host,
		person,
		async (own) => {
			const things = await own.get(Things, {});
			const name = nameWith(run, title);
			const places = await own.get(RolePlaces, {
				under: workspace,
				kind: SessionWorkspace.name,
				containers: false,
				makes: "",
				activity: false,
			});
			const before = (await until(places.list, () => true, own)).rows.find((row) => row.name === name);
			if (before !== undefined) return sessionOf(before.workspace);
			const by = { kind: "person", person } as const;
			const named = { workspace, name, input, by };
			return sessionOf((await makeWorkspace(things, SessionWorkspace, named, own)).workspace);
		},
		ctx,
	);
}

/** Gives a session its title, once it is written down whose it is. A name a person gave it stays. */
export function giveName(
	host: ServerRuntime["host"],
	{ person, title, run }: Pick<NewSession, "person" | "title" | "run">,
	session: SessionId,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<void> {
	return asPerson(
		host,
		person,
		async (own) => {
			const place = await own.get(Workspace, { workspace: session });
			if ((await until(place.info, () => true, own)).name !== nameWith(run, title)) return;
			await withTicks(place, "rename")?.setName({ name: title.slice(0, 200) }, own);
		},
		ctx,
	);
}

function nameWith(run: string, title: string): string {
	return `${title.slice(0, 150)} [${run}]`;
}

/** Gives the agent `text`, between two steps where it works; placed once per `requestId`, however often this runs. */
export async function tell(
	session: SessionId,
	text: string,
	requestId: string,
	from: Speaker,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<void> {
	const author = { kind: "plugin", ...from } as const;
	await (await ctx.get(SessionControl, { session })).send({ text, author, requestId, whenBusy: "steer" }, ctx);
}
