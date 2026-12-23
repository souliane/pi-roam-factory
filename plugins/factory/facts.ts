// What Pi's lists show of a factory without opening it: its figures, and whether it needs somebody. Published whenever
// they change, and at the server's start for every factory. A place of the factory's own shows its factory's.

import {
	type Attention,
	type Ctx,
	epochNow,
	type FacetHost,
	type JsonValue,
	PI_WORKSPACE,
	type PiRoamPrincipal,
	reportError,
	SelectionList,
	type SelectionRow,
	type SelectionRowKey,
	until,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { setRowFacts, Things, WorkspaceKindOf } from "@earendil-works/pi-roam/v1/server";
import { eachChange } from "../shared/each-change.ts";
import { FactoryKind, type FactorySummary } from "./contract.ts";
import { Factories } from "./factories.ts";
import { figuresOf, isFigures, sameFigures } from "./figures.ts";
import { FactoryStore } from "./own.server.ts";
import { FactoryPlace } from "./place.ts";
import { factoryPlugin } from "./plugin.ts";

const Facts = factoryPlugin.local("facts", { version: 1, params: {}, members: {} });

/** More rows than all factories of a Pi have together. */
const ROWS_MAX = 20_000;

type Factory = {
	readonly thing: SelectionRowKey;
	readonly workspace: WorkspaceId;
	readonly figures: FactorySummary;
	/** What the lists say of it so far. */
	readonly said: JsonValue;
};

type Work = { readonly factory: string } & Parameters<typeof figuresOf>[0][number];
type Fail = { readonly factory: string } & Parameters<typeof figuresOf>[1][number];

/** Publishes the facts of every factory on `host`, for as long as the host lives. */
export function serveFacts(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(Facts, (_params, self) => {
		const store = self.get(FactoryStore, {});
		// Pi's own list: a factory is in it from the moment it can have facts.
		const listed = self.get(SelectionList, { workspace: PI_WORKSPACE, selection: Factories.name, screen: "facts" });
		const works = self.liveQuery(store.works.all, {}, { first: ROWS_MAX });
		const fails = self.liveQuery(store.fails.all, {}, { first: ROWS_MAX });
		const asks = self.liveQuery(store.asks.all, {}, { first: ROWS_MAX });
		const factories = self.derive([listed.list, works, fails, asks], ([{ rows, moreAfter }, work, fail, ask]) => ({
			rows: rows.map((row) => factoryOf(row, { works: work.rows, fails: fail.rows, asks: ask.rows })),
			moreAfter,
		}));
		self.onLive((ctx) =>
			eachChange(
				factories,
				async ({ rows, moreAfter }) => {
					for (const factory of rows) await publish(factory, ctx);
					if (moreAfter) await listed.more(ctx);
				},
				ctx,
			),
		);
		return {};
	});
}

type Everything = {
	readonly works: readonly Work[];
	readonly fails: readonly Fail[];
	readonly asks: readonly { readonly factory: string }[];
};

function factoryOf({ row, parent, summary }: SelectionRow, { works, fails, asks }: Everything): Factory {
	const its = ({ factory }: { readonly factory: string }) => factory === row;
	const figures = figuresOf(works.filter(its), fails.filter(its), asks.filter(its).length);
	return { thing: row, workspace: parent, figures, said: summary };
}

/** Publishes what a factory's row says, and its own place's, where the lists say something else. */
async function publish({ thing, workspace, figures, said }: Factory, ctx: Ctx<PiRoamPrincipal>): Promise<void> {
	try {
		const things = await ctx.get(Things, {});
		const facts = { touchedAt: epochNow(), attention: attentionOf(figures), summary: figures };
		if (!says(said, figures)) await setRowFacts(things, FactoryKind, { row: thing, ...facts }, ctx);
		const { kind } = await ctx.get(WorkspaceKindOf, { workspace });
		if ((await until(kind, () => true, ctx)) !== FactoryPlace.name) return;
		const [place] = await things.factsOf({ rows: [workspace] }, ctx);
		if (place !== undefined && !says(place.summary, figures))
			await setRowFacts(things, FactoryPlace, { row: workspace, ...facts }, ctx);
	} catch (error) {
		// The next change publishes them again, and the next start does.
		if (ctx.abortSignal?.aborted !== true)
			reportError(`The factory: the facts of ${thing} were not published`, error, ctx);
	}
}

function says(summary: unknown, figures: FactorySummary): boolean {
	return isFigures(summary) && sameFigures(summary, figures);
}

/** What asks most of a person comes first. */
function attentionOf({ waiting, failing, working }: FactorySummary): Attention {
	if (waiting > 0) return "needs-you";
	if (failing > 0) return "failed";
	return working > 0 ? "working" : "none";
}
