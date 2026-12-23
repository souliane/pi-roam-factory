// The making step: where the clones go, which repositories, the model if Pi has no default, and what shall run from the start. What an agent suggested is
// filled in. It says that the repositories are checked at once.

import type { InputOf } from "@earendil-works/pi-roam/v1";
import type { Location } from "@earendil-works/pi-roam/v1/harness";
import {
	InputRow,
	type MakeProps,
	type MakeState,
	RowHeading,
	RowList,
	RowNote,
	useMakeState,
	useMessages,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { LocationPicker } from "@earendil-works/pi-roam/v1/web/sessions";
import { useState } from "react";
import { Choices } from "./choices.tsx";
import { type FactoryKind, PRESETS } from "./contract.ts";
import { type FirstModel, FirstModelRows, useFirstModel } from "./first-model.tsx";
import { messages } from "./messages.ts";
import { presetWords } from "./names.ts";
import { repositoryName } from "./repository-name.ts";

export function FactoryMake({ workspace, prefill, onState }: MakeProps<InputOf<typeof FactoryKind>>) {
	const { t } = useMessages(messages);
	const [typed, setTyped] = useState(prefill?.repositories?.join(", ") ?? "");
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: shown only; the server finds the folder again when it makes it
	const suggested = prefill?.location as Location | undefined;
	const [location, setLocation] = useState<Location | null>(suggested ?? null);
	const [preset, setPreset] = useState(prefill?.preset ?? "");
	const model = useFirstModel(workspace, prefill?.model);
	useMakeState(onState, () => stepState({ typed, location, preset, model }, (key) => t(key)), [
		typed,
		location,
		preset,
		model,
		t,
	]);
	return (
		<>
			<RowList>
				<ValueRow
					control={
						<LocationPicker
							empty={messages.message("choosePlace")}
							look="row"
							onChange={setLocation}
							value={location}
							workspace={workspace}
						/>
					}
					description={t("placeLine")}
					label={t("place")}
				/>
				<InputRow
					data={{ "data-factory-first": "" }}
					description={t("makeRepositoriesLine")}
					label={t("makeRepositories")}
					onChange={setTyped}
					placeholder="acme/shop"
					value={typed}
				/>
				<FirstModelRows model={model} />
			</RowList>
			<RowNote>{t("makeCheck")}</RowNote>
			<RowHeading>{t("makePreset")}</RowHeading>
			<Choices
				label={t("makePreset")}
				onChoose={setPreset}
				options={PRESETS.map(({ preset: value }) => {
					const { name, line } = presetWords(value);
					return { value, name: t(name), line: t(line) };
				})}
				value={preset}
			/>
		</>
	);
}

type Filled = {
	readonly typed: string;
	readonly location: Location | null;
	readonly preset: string;
	readonly model: FirstModel;
};

type Missing = "placeMissing" | "repositoryInvalid" | "modelMissing" | "presetMissing";

/** What the step tells its frame: what is still missing, or what to make. */
function stepState(
	{ typed, location, preset, model }: Filled,
	say: (key: Missing) => string,
): MakeState<InputOf<typeof FactoryKind>> {
	const missing = (line: string) => ({ kind: "missing", line }) as const;
	if (location === null) return missing(say("placeMissing"));
	const names = typed.split(/[\s,]+/).filter((name) => name !== "");
	const repositories = names.map(repositoryName).filter((name) => name !== undefined);
	if (repositories.length < names.length) return missing(say("repositoryInvalid"));
	if (model.kind === "waiting") return { kind: "waiting" };
	if (model.kind === "failed") return missing(model.why);
	if (model.kind === "asked" && model.value === null) return missing(say("modelMissing"));
	if (preset === "") return missing(say("presetMissing"));
	return { kind: "ready", input: { location, preset, ...someOf(repositories), ...chosenIn(model) } };
}

function someOf(repositories: readonly string[]) {
	return repositories.length === 0 ? {} : { repositories: [...repositories] };
}

/** The model to send: Pi's default stays Pi's. */
function chosenIn(model: FirstModel) {
	return model.kind === "asked" && model.value !== null ? { model: model.value } : {};
}
