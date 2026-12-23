// The agents' tools: the main agent keeps the list, a subagent reads it and says how its own items go.

import {
	agentKind,
	agentTool,
	arr,
	type Context,
	type Ctx,
	described,
	int,
	invalid,
	obj,
	oneOf,
	opt,
	type PiRoamPrincipal,
	type Static,
	sessionOf,
	str,
	Workspace,
} from "@earendil-works/pi-roam/v1";
import { conversationKey } from "@earendil-works/pi-roam/v1/harness";
import { chord, LiveDoc, type ToolExecutionApi } from "@earendil-works/pi-roam/v1/worker";
import {
	answered,
	defineTool,
	getThingWith,
	makeAsAgents,
	type SessionObjects,
	topLevel,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { type From, type Item, ItemChanges, NewItems, State, TodoId, TodoKind } from "./contract.ts";
import { visible } from "./hint.ts";

/** What the tools need of the worker. */
export type Desk = {
	readonly here: SessionObjects["here"];
	/** The nearest list the agents hold. */
	readonly nearest: TodoId | undefined;
	/** The name of the calling conversation, a subagent's. */
	readonly nameOf: (api: Pick<ToolExecutionApi, "conversationId">) => string | undefined;
};

export const TOOLS = agentKind(TodoKind.name);

const LIST = opt(
	described(
		TodoId,
		`Another list than the nearest one: a row's \`thing\` from ${agentTool(Workspace.name, "things")}`,
	),
);

const NUMBER = described(int(), "The item's number on the list");
/** An item as an agent reads it; a field that is left out is empty. */
const Told = obj({
	item: int(),
	text: str(),
	state: State,
	who: opt(str()),
	waitsFor: opt(str()),
	doneWhen: opt(str()),
	proof: opt(str()),
	links: opt(arr(obj({ title: str(), url: str() }))),
});
type Told = Static<typeof Told>;

const NAME = "To-do list";

/** The tools, over `desk`. */
export function todoTools(desk: Desk) {
	return [add(desk), change(desk), done(desk), read(desk), report(desk)];
}

function add(desk: Desk) {
	return defineTool({
		name: agentTool(TodoKind.name, "add"),
		description:
			"Adds items to the to-do list, several at once; makes the list in your session when there is none. `text`: one " +
			"line. `who`: the subagent, session or person on it. `doneWhen`: only where that isn't plain. `state`: open " +
			"(left out), working, asks (the person has to do or decide something), waits (for anything else; say `waitsFor`) or done. Each keeps a link to the " +
			"message you are answering. Answers their numbers.",
		scope: "main",
		parameters: obj({ items: NewItems, list: LIST }),
		structuredOutputSchema: obj({ items: arr(int()) }),
		execute: async ({ items, list }, api, context) => {
			const from = await messageOf(desk, api, context);
			const numbers = await chord(async (ctx) => {
				const at =
					list ??
					desk.nearest ??
					(await makeAsAgents(desk.here, undefined, TodoKind, { name: NAME, input: {} }, ctx));
				return (await getThingWith(TodoKind, at, "write", ctx)).add(
					{ items, ...(from === undefined ? {} : { from }) },
					ctx,
				);
			}, context);
			return answered({ items: numbers });
		},
	});
}

function change(desk: Desk) {
	return defineTool({
		name: agentTool(TodoKind.name, "change"),
		description:
			"Changes items of the to-do list, several at once: each field given replaces its own, all or nothing. For " +
			"`state` done give `proof`, or call done.",
		scope: "main",
		parameters: obj({ changes: ItemChanges, list: LIST }),
		structuredOutputSchema: obj({}),
		execute: async ({ changes, list }, _api, context) => {
			await chord(async (ctx) => (await writable(desk, list, ctx)).change({ changes }, ctx), context);
			return answered({});
		},
	});
}

function done(desk: Desk) {
	return defineTool({
		name: agentTool(TodoKind.name, "done"),
		description:
			"Ticks items off, several at once. `proof`: what shows that it is done, such as a commit, a test that passed or " +
			"what you saw; not that somebody said so.",
		scope: "main",
		parameters: obj({
			items: arr(obj({ item: NUMBER, proof: str({ min: 1, max: 500 }) }), { min: 1, max: 50 }),
			list: LIST,
		}),
		structuredOutputSchema: obj({}),
		execute: async ({ items, list }, _api, context) => {
			const changes = items.map((each) => ({ ...each, state: "done" as const }));
			await chord(async (ctx) => (await writable(desk, list, ctx)).change({ changes }, ctx), context);
			return answered({});
		},
	});
}

function read(desk: Desk) {
	return defineTool({
		name: agentTool(TodoKind.name, "read"),
		description: "The to-do list, in its order. Without what is done unless `done` is true.",
		parameters: obj({ done: opt(oneOf(true, false)), list: LIST }),
		structuredOutputSchema: obj({ items: arr(Told) }),
		replay: "safe",
		execute: async ({ done: all = false, list }, _api, context) => {
			const items = await chord(async (ctx) => {
				const at = list ?? desk.nearest;
				return at === undefined ? [] : (await getThingWith(TodoKind, at, "read", ctx)).items.value;
			}, context);
			return answered({ items: items.filter(({ state }) => all || state !== "done").map(toldOf) });
		},
	});
}

/** An item as an agent reads it: without what is empty, which would cost it words. */
function toldOf({ item, text, state, who, waitsFor, doneWhen, proof, links }: Item): Told {
	const given = Object.entries({ who, waitsFor, doneWhen, proof }).filter(([, words]) => words !== "");
	const shown = given.map(([field, words]) => [field, visible(words)]);
	const titled = links.map(({ title, url }) => ({ title: visible(title), url }));
	return {
		item,
		text: visible(text),
		state,
		...Object.fromEntries(shown),
		...(titled.length === 0 ? {} : { links: titled }),
	};
}

function report(desk: Desk) {
	return defineTool({
		name: agentTool(TodoKind.name, "report"),
		description:
			"Says how an item goes that is with you (its `who` is your name): working, asks (a person has " +
			"to do or decide something), waits (for anything else; say `waitsFor`) or done, with `proof`: what shows it.",
		parameters: obj({
			item: NUMBER,
			state: oneOf("working", "waits", "asks", "done"),
			waitsFor: opt(str({ max: 500 })),
			proof: opt(str({ max: 500 })),
			list: LIST,
		}),
		structuredOutputSchema: obj({}),
		execute: async ({ list, ...change }, api, context) => {
			const isMain = await topLevel(api, context);
			await chord(async (ctx) => {
				const held = await writable(desk, list, ctx);
				const name = desk.nameOf(api);
				const isMine = held.items.value.some(({ item, who }) => item === change.item && who !== "" && who === name);
				if (!isMain && !isMine)
					throw invalid("args", `souliane.todo: item ${change.item} isn't with you: tell the main agent instead`);
				return held.change({ changes: [change] }, ctx);
			}, context);
			return answered({});
		},
	});
}

function writable({ nearest }: Desk, list: TodoId | undefined, ctx: Ctx<PiRoamPrincipal>) {
	const at = list ?? nearest;
	if (at === undefined) throw invalid("args", `souliane.todo: there is no to-do list yet: ${TOOLS}__add makes one`);
	return getThingWith(TodoKind, at, "write", ctx);
}

/** The message the calling conversation is answering; `undefined`: it isn't known. */
async function messageOf({ here }: Desk, api: ToolExecutionApi, context: Context): Promise<From | undefined> {
	const entry = await api.commit(
		async (tx) => (await tx.doc(LiveDoc, api.conversationId)).run?.first ?? null,
		context,
	);
	const session = sessionOf(here.info.value.workspace);
	return entry === null ? undefined : { session, conversation: conversationKey(api.conversationId), entry };
}
