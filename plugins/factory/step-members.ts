// A factory's steps as its holders see them: what is set for each, the default's model and tries being the settings' own,
// and the change of one.

import type { Ctx, PiRoamPrincipal, Reference } from "@earendil-works/pi-roam/v1";
import type { FactoryId, Settings } from "./contract.ts";
import type { FactoryStore } from "./own.server.ts";
import type { StepStore } from "./step-store.server.ts";
import { unset } from "./step-store.ts";
import { STEPS, type StepChange, type StepSettings } from "./steps.ts";

/** One of each step in their order, from what is set and the factory's settings. */
export function stepsOf(set: readonly StepSettings[], { model, tries }: Settings): StepSettings[] {
	const defaults =
		model === null
			? { model: null, thinking: null }
			: { model: { provider: model.provider, model: model.model }, thinking: model.thinking };
	return STEPS.map((step) => {
		const own = set.find((each) => each.step === step) ?? unset(step);
		return step === "default" ? { ...own, ...defaults, tries } : own;
	});
}

type At = { readonly factory: FactoryId; readonly settings: Settings };
type Stores = { readonly factory: Reference<typeof FactoryStore>; readonly steps: Reference<typeof StepStore> };

/** Changes a step: the default's model, effort and tries go into the settings, everything else into the step's own row. */
export async function changeStep(
	{ factory, settings }: At,
	{ step, ...change }: StepChange,
	stores: Stores,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<null> {
	if (step === "default") await changeDefault({ factory, settings }, change, stores, ctx);
	else await stores.steps.change({ factory, change: { step, ...change } }, ctx);
	return change.skills === undefined ? null : stores.factory.skillsChanged({ factory }, ctx);
}

async function changeDefault(
	{ factory, settings }: At,
	change: Omit<StepChange, "step">,
	stores: Stores,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<void> {
	const { model, thinking, tries, ...own } = change;
	const changed = { ...modelChange(settings, model, thinking), ...(typeof tries === "number" ? { tries } : {}) };
	if (Object.keys(changed).length > 0) await stores.factory.change({ factory, change: changed }, ctx);
	if (Object.keys(own).length > 0) await stores.steps.change({ factory, change: { step: "default", ...own } }, ctx);
}

/** The settings' model with a new one or a new effort; an effort without a model has nothing to hold for. */
function modelChange(
	settings: Settings,
	model: StepChange["model"],
	thinking: StepChange["thinking"],
): Pick<Partial<Settings>, "model"> {
	if (model === undefined && thinking === undefined) return {};
	const chosen = model === undefined ? settings.model : model;
	if (chosen === null) return { model: null };
	const { provider, model: id } = chosen;
	return { model: { provider, model: id, thinking: thinking ?? settings.model?.thinking ?? "medium" } };
}
