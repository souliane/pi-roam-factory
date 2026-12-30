// Says what a session is to the factories: whether it is below the project of one that wants its chats to hand over. A
// factory right in Pi has no project of its own: there chats stay as they are.

import {
	allow,
	type Ctx,
	callerKeyOf,
	constant,
	deny,
	type FacetHost,
	type PersonId,
	type PiRoamPrincipal,
	type SessionId,
	ThingsList,
	until,
	Workspace,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { LoopsAnywhere } from "../loops/contract.server.ts";
import { ChatRule, type Standing } from "./chat-rule.ts";
import { type FactoryId, FactoryKind } from "./contract.ts";
import { notAsked } from "./more.ts";
import { FactoryStore } from "./own.server.ts";

type Own = Ctx<PiRoamPrincipal>;

export function serveChatRule(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(
		ChatRule,
		({ session }, _principal, _admitted, self) => {
			const runtime = self.registry(ServerRuntime);
			return {
				standing: (_args, ctx) => runtime.value.host.root((own) => standingOf(session, own), ctx),
				askFor: ({ person, factory, wanted }, ctx) =>
					runtime.value.host.root(async (own) => {
						const which = await factoryOf(session, person, factory, own);
						return (await own.get(FactoryStore, {})).askFor({ factory: which, wanted }, own);
					}, ctx),
			};
		},
		{
			admit: ({ session }, principal) =>
				constant(
					principal.kind === "worker" && principal.session === session
						? allow({})
						: deny("souliane.factory: a session's own worker only"),
				),
		},
	);
}

/**
 * Asks Pi first which factories the session is below: far from any, a fault in our store is none of its business. Rejects
 * where it can't be known.
 */
async function standingOf(session: SessionId, ctx: Own): Promise<Standing> {
	const pi = await (await ctx.get(Things, {})).pi({}, ctx);
	const projects = await factoriesAbove(session, pi, ctx);
	if (projects.length === 0) return "free";
	const store = await ctx.get(FactoryStore, {});
	const wanting = await store.handingOver({}, ctx);
	if (!projects.some((place) => wanting.includes(place))) return "free";
	return (await isStarted(session, ctx)) ? "free" : "chat";
}

/** Whether a factory or a loop started `session`. */
async function isStarted(session: SessionId, ctx: Own): Promise<boolean> {
	const [store, loops] = [await ctx.get(FactoryStore, {}), await ctx.get(LoopsAnywhere, {})];
	return (await store.started({ session }, ctx)) || (await loops.started({ session }, ctx));
}

/** The factory a chat asks for more: one whose settings the person who wrote there may change, whatever its agent may. */
async function factoryOf(session: SessionId, person: PersonId, asked: FactoryId | undefined, ctx: Own) {
	if (await isStarted(session, ctx)) throw notAsked("Only a person's chat asks for this.");
	const theirs = await factoriesOf(person, ctx);
	const [first, ...others] = asked === undefined ? theirs : theirs.filter(({ factory }) => factory === asked);
	if (first === undefined) throw notAsked("There is no such factory whose settings this person may change.");
	if (others.length === 0) return first.factory;
	const names = theirs.map(({ factory, name, place }) => `“${name}” in “${place}”: ${factory}`);
	throw notAsked(`Which \`factory\`? Ask the person if they didn't say.\n${names.join("\n")}`);
}

/** The factories whose settings `person` may change now. */
async function factoriesOf(person: PersonId, ctx: Own) {
	const things = await ctx.get(Things, {});
	const callerKey = callerKeyOf({ kind: "person", person });
	const found: { factory: FactoryId; name: string; place: string }[] = [];
	for (const { factory, workspace } of await (await ctx.get(FactoryStore, {})).places({}, ctx)) {
		const own = await things.answerOf({ workspace, thing: factory, callerKey }, ctx);
		if (own?.ticks.includes("configure") !== true) continue;
		const place = await things.answerOf({ workspace, thing: workspace, callerKey }, ctx);
		found.push({ factory, name: own.name, place: place?.name ?? "" });
	}
	return found;
}

/** The places with a factory that `session` is in, the nearest first; Pi itself is none. */
async function factoriesAbove(session: SessionId, pi: WorkspaceId, ctx: Own): Promise<readonly WorkspaceId[]> {
	const places: WorkspaceId[] = [];
	for (let place = await parentOf(session, ctx); place !== null && place !== pi; place = await parentOf(place, ctx))
		if (await hasFactory(place, ctx)) places.push(place);
	return places;
}

async function parentOf(workspace: WorkspaceId, ctx: Own): Promise<WorkspaceId | null> {
	return (await until((await ctx.get(Workspace, { workspace })).info, () => true, ctx)).parent;
}

async function hasFactory(workspace: WorkspaceId, ctx: Own): Promise<boolean> {
	const { list } = await ctx.get(ThingsList, { workspace, kind: FactoryKind.name, from: "" });
	const following = await list.watch(ctx);
	try {
		return following.value.rows.some(({ from }) => from === null);
	} finally {
		await following.stop();
	}
}
