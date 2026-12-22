// The models of a Pi on page stand-ins: what its one provider offers, and the default for new sessions.

import { allow, listOf, obj, ordered, plugin, Server, str } from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import {
	ListedProvider,
	ModelInfo,
	ModelsRefreshedAt,
	ProviderId,
	SessionModels,
} from "@earendil-works/pi-roam/v1/providers";
import { SessionDefaultsKind } from "@earendil-works/pi-roam/v1/sessions";
import { ids } from "@earendil-works/pi-roam/v1/testing";
import { type PageStandInsOptions, standIn, standInRows, standInValue } from "@earendil-works/pi-roam/v1/testing/page";

const PROVIDER = "claude" as ProviderId;
const DEFAULTS = ids.thing("defaults", SessionDefaultsKind);

export const SONNET: ModelChoice = { provider: PROVIDER, model: ids.model("claude-sonnet"), thinking: "medium" };
export const OPUS: ModelChoice = { provider: PROVIDER, model: ids.model("claude-opus"), thinking: "medium" };

const NAMES = new Map([
	[SONNET.model, "Claude Sonnet"],
	[OPUS.model, "Claude Opus"],
]);

/** A provider's own list of models. Pi Roam's pages hold it by this name; its contract isn't in the public ones. */
const ProviderModels = plugin("pi.providers").remote("model-provider-models", {
	version: 1,
	params: { provider: ProviderId },
	hostAddress: () => Server(),
	admission: obj({}),
	state: { providerName: str(), refreshedAt: ModelsRefreshedAt, defined: str(), models: listOf(ModelInfo) },
});

/** What the page never asks. */
const notHere = () => Promise.reject(new Error("not played here"));

export type PiModels = { readonly offered: readonly ModelChoice[]; readonly byDefault: ModelChoice | null };

/** A Pi with these models, for `pageStandIns`. */
export function withModels({ offered, byDefault }: PiModels): Required<Pick<PageStandInsOptions, "tree" | "serve">> {
	const providers = standInRows("providers", ordered(ListedProvider, { key: ["provider"], order: ["at"] }), [
		{ provider: PROVIDER, name: "Claude", at: 0 },
	]);
	const models = standInRows(
		"models",
		ordered(ModelInfo, { key: ["model"], order: ["contextWindow"] }),
		offered.map(({ model }, place) => ({
			model,
			name: NAMES.get(model) ?? model,
			reasoning: true,
			contextWindow: 200_000 + place,
			cost: { input: 3, output: 15, cacheRead: 0.3, cacheWrite: 3.75 },
		})),
	);
	const defaults = { model: byDefault, location: null, shared: true, opensWith: null };
	return {
		tree: {
			workspace: ids.workspace("pi"),
			kind: ids.kind("pi.things.pi"),
			name: "Root",
			role: "editor",
			things: [{ thing: DEFAULTS, kind: SessionDefaultsKind.name, name: "Session defaults", ticks: ["read"] }],
		},
		serve: [
			providers,
			models,
			{
				serve: (host) => {
					host.serve(
						SessionModels,
						(_params, _principal, _admitted, self) => ({
							complete: standInValue<boolean>(true).watch(self),
							providers: standInValue([PROVIDER]).watch(self),
							listed: providers.list(self, "listed").value,
							definition: notHere,
							list: notHere,
							typed: notHere,
						}),
						{ admit: (_params, _principal, self) => self.derive([], () => allow({})) },
					);
					host.serve(
						ProviderModels,
						(_params, _principal, _admitted, self) => ({
							providerName: standInValue<string>("Anthropic").watch(self),
							refreshedAt: standInValue<ModelsRefreshedAt>({ kind: "none" }).watch(self),
							defined: standInValue<string>("").watch(self),
							models: models.list(self, "models").value,
						}),
						{ admit: (_params, _principal, self) => self.derive([], () => allow({})) },
					);
				},
			},
			standIn(SessionDefaultsKind, ({ self }) => ({
				defaults: () => standInValue(defaults).watch(self),
				setFields: notHere,
			})),
		],
	};
}
