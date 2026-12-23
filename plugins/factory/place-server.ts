// The factory's own place on the server: what it is made with, and where each factory is when people move it.

import {
	type Ctx,
	type FacetHost,
	forbidden,
	type PiRoamPrincipal,
	SelectionList,
	sleep,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { Things, workspaceServer } from "@earendil-works/pi-roam/v1/server";
import { LoopsKind } from "../loops/contract.ts";
import { eachChange } from "../shared/each-change.ts";
import { FENCE, isClosed, letDown } from "../shared/fence/close.ts";
import { startFolder, usable } from "../shared/machine-use.ts";
import { type FactoryId, FactoryKind } from "./contract.ts";
import { Factories, FactoryApp } from "./factories.ts";
import { mustHaveModels } from "./no-session.ts";
import { FactoryStore } from "./own.server.ts";
import { FactoryPlace } from "./place.ts";
import { factoryPlugin } from "./plugin.ts";
import { refused } from "./refused.ts";
import { loopsOn } from "./rows.ts";

/** How often it is looked for something new that the places need. */
const LET_DOWN_MS = 30_000;

/** Follows where the factories are. */
const Places = factoryPlugin.local("places", { version: 1, params: {}, members: {} });

/** Serves the place's kind on `host`. */
export function servePlace(host: FacetHost<PiRoamPrincipal>): void {
	workspaceServer(host, FactoryPlace, {
		making: async ({ parent, input, by }, ctx) => {
			if (by.kind !== "person") throw forbidden("souliane.factory: a person makes a factory");
			const caller = { kind: "person", person: by.person } as const;
			// Asked of the place it is made in: the new one isn't there before the commit.
			const location =
				input.location === undefined
					? await startFolder(parent, caller, ctx)
					: await usable(parent, input.location, caller, ctx);
			if (location === undefined) throw refused("noMachine");
			if (loopsOn(input.preset ?? "off").length > 0) await mustHaveModels(parent, [input.model ?? null], ctx);
			return {
				opensWith: { kind: "app", app: FactoryApp },
				things: [
					{ kind: FactoryKind, name: "Factory", input: { ...input, location }, fixed: true },
					{ kind: LoopsKind, name: "Loops", input: {}, fixed: true },
					...FENCE.map(({ kind, name, input: set }) => ({ kind, name, input: set, fixed: true })),
				],
			};
		},
		made: async ({ workspace }, ctx) => letDown(workspace, [], ctx),
	});
	host.serve(Places, (_params, self) => {
		self.onLive(followFactories);
		self.onLive(keepLettingDown);
		return {};
	});
}

/** Tells the store where each factory is, also after a person moved it. */
async function followFactories(ctx: Ctx<PiRoamPrincipal>): Promise<void> {
	const pi = await (await ctx.get(Things, {})).pi({}, ctx);
	const factories = await ctx.get(SelectionList, {
		workspace: pi,
		selection: Factories.name,
		screen: "factory-places",
	});
	await eachChange(
		factories.list,
		async ({ rows, moreAfter }) => {
			for (const { row, parent } of rows) await placed(row, parent, ctx);
			if (moreAfter) await factories.more(ctx);
		},
		ctx,
	);
}

async function placed(row: string, workspace: WorkspaceId, ctx: Ctx<PiRoamPrincipal>): Promise<void> {
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: the Selection lists factories only.
	const at = { factory: row as FactoryId, workspace };
	await (await ctx.get(FactoryStore, {})).placed(at, ctx);
}

/** What a person adds further up later, such as a model, has to be let down before a closed place has it. */
async function keepLettingDown(ctx: Ctx<PiRoamPrincipal>): Promise<void> {
	while (true) {
		for (const { workspace } of await (await ctx.get(FactoryStore, {})).places({}, ctx))
			if (await isClosed(workspace, ctx)) await letDown(workspace, [], ctx);
		await sleep(LET_DOWN_MS, ctx);
	}
}
