// Which model agents think with, in a settings list.

import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { RowNote, useMessages } from "@earendil-works/pi-roam/v1/web";
import { ModelPicker, useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import { startTransition, useOptimistic } from "react";
import { messages } from "./messages.ts";
import { RowError } from "./row-error.tsx";

/** The model as rows of a settings list; `null`: none chosen. */
export function ModelRows({
	workspace,
	value,
	none,
	onChange,
}: {
	readonly workspace: WorkspaceId;
	readonly value: ModelChoice | null;
	/** What holds while none is chosen, as a sentence; left out: what a new session here starts with. */
	readonly none?: string;
	readonly onChange: ((model: ModelChoice | null) => unknown) | undefined;
}) {
	const { t } = useMessages(messages);
	const offered = useSessionModels(workspace, "new");
	const [shown, show] = useOptimistic(value);
	const pick =
		onChange === undefined
			? undefined
			: (model: ModelChoice | null) =>
					startTransition(async () => {
						show(model);
						await onChange(model);
					});
	return (
		<>
			<ModelPicker
				models={offered.kind === "ready" ? offered.rows : undefined}
				onChange={pick}
				onNone={pick === undefined ? undefined : () => pick(null)}
				value={shown}
				variant="rows"
			/>
			{shown === null ? (
				<li>
					<RowNote>{none ?? t("noModel")}</RowNote>
				</li>
			) : null}
			<RowError text={problemOf(offered)} />
		</>
	);
}

/** Why the models can't be offered. */
function problemOf(offered: ReturnType<typeof useSessionModels>): string | undefined {
	if (offered.kind === "failed") return offered.error;
	return offered.kind === "unavailable" ? offered.why : undefined;
}
