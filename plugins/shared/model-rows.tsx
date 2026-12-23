// Which model agents think with, in a settings list.

import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { RowNote } from "@earendil-works/pi-roam/v1/web";
import { ModelPicker, useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import { startTransition, useOptimistic } from "react";
import { RowError } from "./row-error.tsx";

/** The model as rows of a settings list; `null`: what a new session here starts with. */
export function ModelRows({
	workspace,
	value,
	onChange,
	none,
}: {
	readonly workspace: WorkspaceId;
	readonly value: ModelChoice | null;
	readonly onChange: ((model: ModelChoice | null) => unknown) | undefined;
	/** What no choice means. */
	readonly none: string;
}) {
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
	const problem = problemOf(offered);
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
					<RowNote>{none}</RowNote>
				</li>
			) : null}
			<RowError text={problem} />
		</>
	);
}

/** Why no model can be chosen; `undefined`: one can, or they still load. */
function problemOf(offered: ReturnType<typeof useSessionModels>): string | undefined {
	if (offered.kind === "failed") return offered.error;
	return offered.kind === "unavailable" ? offered.why : undefined;
}
