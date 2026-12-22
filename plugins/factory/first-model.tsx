// The model in the making step: Pi's default for new sessions where there is one, by its name; else the person chooses,
// with the first one offered filled in.

import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import type { ProviderRows } from "@earendil-works/pi-roam/v1/providers";
import { ErrorLine, RowNote, useMessages, ValueRow } from "@earendil-works/pi-roam/v1/web";
import {
	firstOffered,
	ModelPicker,
	type SessionModelsHold,
	useModelNotice,
	useSessionModels,
} from "@earendil-works/pi-roam/v1/web/providers";
import { type NearestDefaults, useNearestDefaults } from "@earendil-works/pi-roam/v1/web/sessions";
import { useMemo, useState } from "react";
import { messages } from "./messages.ts";

/** The model a new factory starts with. */
export type FirstModel =
	| { readonly kind: "waiting" }
	/** Pi's default, which it takes without being asked. */
	| { readonly kind: "default"; readonly name: string }
	| {
			readonly kind: "asked";
			readonly value: ModelChoice | null;
			readonly rows: readonly ProviderRows[];
			readonly choose: (model: ModelChoice) => void;
	  }
	| { readonly kind: "failed"; readonly why: string };

export function useFirstModel(workspace: WorkspaceId, suggested: ModelChoice | undefined): FirstModel {
	const nearest = useNearestDefaults(workspace);
	const offered = useSessionModels(workspace, "new");
	const [chosen, choose] = useState(suggested);
	// Kept while nothing changes: the step tells its frame at each new one.
	return useMemo(
		() => firstModel({ nearest, offered, suggested, chosen, choose }),
		[nearest, offered, suggested, chosen],
	);
}

function firstModel({
	nearest,
	offered,
	suggested,
	chosen,
	choose,
}: {
	readonly nearest: NearestDefaults;
	readonly offered: SessionModelsHold;
	readonly suggested: ModelChoice | undefined;
	readonly chosen: ModelChoice | undefined;
	readonly choose: (model: ModelChoice) => void;
}): FirstModel {
	if (nearest.kind === "loading" || offered.kind === "loading") return { kind: "waiting" };
	if (nearest.kind === "failed") return { kind: "failed", why: nearest.error };
	if (offered.kind === "failed") return { kind: "failed", why: offered.error };
	if (offered.kind === "unavailable") return { kind: "failed", why: offered.why };
	const { rows } = offered;
	const name = nameOf(rows, nearest.defaults?.model ?? null);
	if (name !== undefined && suggested === undefined) return { kind: "default", name };
	return { kind: "asked", value: chosen ?? firstOffered(rows), rows, choose };
}

/** The name of `choice`, if it is among those offered. */
function nameOf(rows: readonly ProviderRows[], choice: ModelChoice | null): string | undefined {
	if (choice === null) return undefined;
	const provider = rows.find((each) => each.provider === choice.provider);
	return provider?.models.find(({ model }) => model === choice.model)?.name;
}

/** Its rows in the making step's list. */
export function FirstModelRows({ model }: { readonly model: FirstModel }) {
	const { t } = useMessages(messages);
	switch (model.kind) {
		case "waiting":
			return null;
		case "failed":
			return (
				<li>
					<ErrorLine text={model.why} />
				</li>
			);
		case "default":
			return <ValueRow description={t("modelDefault", model.name)} label={t("model")} />;
		case "asked":
			return <Asked {...model} />;
	}
}

function Asked({ value, rows, choose }: Extract<FirstModel, { readonly kind: "asked" }>) {
	const { t } = useMessages(messages);
	const notice = useModelNotice(rows, value);
	return (
		<>
			<ModelPicker models={rows} onChange={choose} value={value} variant="rows" />
			<li>
				<RowNote>{notice ?? t("modelLine")}</RowNote>
			</li>
		</>
	);
}
