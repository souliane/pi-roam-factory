// What the engine answered, as a job keeps it from its end to the transaction that writes it. The engine's own types say
// what these are (`engine/shapes.ts`).

import { arr, bool, lit, nul, obj, opt, type Static, str, union } from "@earendil-works/pi-roam/v1";
import type { TickOutput, Warn } from "./engine/shapes.ts";
import { isFromGitHub, SINCE_THE_FIRST } from "./item-tables.ts";

const Warning = obj({ text: str(), url: union([str(), nul()]) });
const Warnings = arr(Warning);

/** A check's answer; `machine` left out: one that version 1 kept. */
export const KeptCheck = obj({
	warnings: Warnings,
	machine: opt(union([obj({ text: str(), details: arr(str()) }), nul()])),
});

/** The repositories there are. */
export const KeptRepositories = obj({
	repositories: arr(obj({ repository: str(), public: bool(), archived: bool(), fork: bool() })),
});

/** Why there is no answer, in one plain sentence; `retry`: trying again may help. */
export const EngineFailure = obj({ kind: lit("failed"), text: str(), retry: bool() });

/** Why there is no answer (see `EngineFailure`). */
export type EngineFailure = Static<typeof EngineFailure>;

/** Reads a tick's answer that a job kept; one kept by an earlier version lacks what the engine learned to say since. */
export function tickAnswer(kept: string): TickOutput {
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: the plugin's own words, written from the engine's answer.
	const said = JSON.parse(kept) as TickOutput;
	return {
		...said,
		items: said.items.map((item) => ({
			...SINCE_THE_FIRST,
			...item,
			isByOutsider: item.isByOutsider ?? isFromGitHub(item),
		})),
		actions: said.actions.map((action) => (action.type === "start" ? { ...NEW_IN_STARTS, ...action } : action)),
		steps: said.steps ?? [],
	};
}

const NEW_IN_STARTS = { env: {} };

/** A warning as the pages show it. */
export function shownWarning({ text, url }: Warn): { text: string; url?: string } {
	return url === null ? { text } : { text, url };
}
