// Keeps what is set for each step, a row per step that says something.

import {
	and,
	arr,
	type ColumnsOf,
	eq,
	evolveTable,
	type FacetHost,
	inArray,
	int,
	json,
	not,
	nul,
	obj,
	type PiRoamPrincipal,
	query,
	type RowOf,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import type { ModelId, ProviderId } from "@earendil-works/pi-roam/v1/providers";
import { FactoryId } from "./contract.ts";
import { factoryPlugin } from "./plugin.ts";
import { StepStore } from "./step-store.server.ts";
import { STEPS, type StepName, type StepSettings } from "./steps.ts";

type Thinking = ModelChoice["thinking"];

export const FirstStepRows = factoryPlugin.table("step-settings", {
	version: 1,
	columns: {
		factory: FactoryId,
		step: str<StepName>(),
		model: json(union([obj({ provider: str<ProviderId>(), model: str<ModelId>() }), nul()]), { version: 1 }),
		/** `""`: not set. */
		thinking: str<"" | Thinking>(),
		/** 0: not set, as with `tries`. */
		minutes: int(),
		tries: int(),
		skills: json(union([arr(str()), nul()]), { version: 1 }),
	},
	key: ["factory", "step"],
});

/** Version 2: the tries are one number for all steps, a setting. */
export const StepRowsWithSkills = evolveTable(FirstStepRows, (t) => t.drop("tries"));

/** Version 3: nobody chooses skills for a step: every agent is offered all of them. */
export const StepRows = evolveTable(StepRowsWithSkills, (t) => t.drop("skills"));

type StepRow = RowOf<ColumnsOf<typeof StepRows>>;

/** Serves `StepStore` on `facet`. */
export function serveStepStore(facet: FacetHost<PiRoamPrincipal>): void {
	facet.serve(StepStore, (_params, self) => {
		const rows = self.table(StepRows);
		// 0.0.2 had a step more.
		self.onLive((ctx) => self.tx(async (tx) => tx.deleteWhere(rows, (row) => not(inArray(row.step, STEPS))), ctx));
		return {
			set: self.queries(
				rows,
				{ map: settingsOf },
				{
					of: ({ factory }) =>
						query(StepRows).where((row) => and(eq(row.factory, factory), inArray(row.step, STEPS))),
				},
			),
			change: ({ factory, change }, ctx) =>
				self.tx(async (tx) => {
					const { step } = change;
					const known = await tx.get(rows, { factory, step });
					const before = known === undefined ? unset(step) : settingsOf(known);
					tx.put(rows, rowOf(factory, { ...before, ...change }));
					return null;
				}, ctx),
			forget: ({ factory }, ctx) =>
				self.tx(async (tx) => {
					tx.deleteWhere(rows, (row) => eq(row.factory, factory));
					return null;
				}, ctx),
		};
	});
}

/** A step for which nothing is set. */
export function unset(step: StepName): StepSettings {
	return { step, model: null, thinking: null, minutes: null };
}

function settingsOf({ step, model, thinking, minutes }: StepRow): StepSettings {
	return { step, model, thinking: thinking === "" ? null : thinking, minutes: minutes === 0 ? null : minutes };
}

function rowOf(factory: FactoryId, { step, model, thinking, minutes }: StepSettings): StepRow {
	return { factory, step, model, thinking: thinking ?? "", minutes: minutes ?? 0 };
}
