// Keeps what is set for each step, a row per step that says something.

import {
	arr,
	type ColumnsOf,
	eq,
	type FacetHost,
	int,
	json,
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
import type { SkillName, StepName, StepSettings } from "./steps.ts";

type Thinking = ModelChoice["thinking"];

export const StepRows = factoryPlugin.table("step-settings", {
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
		skills: json(union([arr(str<SkillName>()), nul()]), { version: 1 }),
	},
	key: ["factory", "step"],
});

type StepRow = RowOf<ColumnsOf<typeof StepRows>>;

/** Serves `StepStore` on `facet`. */
export function serveStepStore(facet: FacetHost<PiRoamPrincipal>): void {
	facet.serve(StepStore, (_params, self) => {
		const rows = self.table(StepRows);
		return {
			set: self.queries(
				rows,
				{ map: settingsOf },
				{ of: ({ factory }) => query(StepRows).where((row) => eq(row.factory, factory)) },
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
	return { step, model: null, thinking: null, minutes: null, tries: null, skills: null };
}

function settingsOf({ step, model, thinking, minutes, tries, skills }: StepRow): StepSettings {
	return {
		step,
		model,
		thinking: thinking === "" ? null : thinking,
		minutes: minutes === 0 ? null : minutes,
		tries: tries === 0 ? null : tries,
		skills,
	};
}

function rowOf(factory: FactoryId, { step, model, thinking, minutes, tries, skills }: StepSettings): StepRow {
	return { factory, step, model, thinking: thinking ?? "", minutes: minutes ?? 0, tries: tries ?? 0, skills };
}
