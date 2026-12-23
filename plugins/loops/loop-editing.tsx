// Changing a loop, or writing a new one: the form, and what it saves.

import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useAction } from "@earendil-works/pi-roam/v1/web";
import type { Adder, MayConfigure } from "./access.ts";
import type { Loop } from "./contract.ts";
import { changeOf, draftOf, EMPTY, newLoop, type Unsaved } from "./draft.ts";
import { LoopForm } from "./loop-form.tsx";

/** The sheet's form over `loop`, or a new one. */
export function Editing({
	loop,
	workspace,
	adder,
	may,
	unsaved,
	setUnsaved,
	onSaved,
}: {
	readonly loop: Loop | undefined;
	readonly workspace: WorkspaceId;
	readonly adder: Adder;
	readonly may: MayConfigure | undefined;
	readonly unsaved: Unsaved | undefined;
	readonly setUnsaved: (unsaved: Unsaved | undefined) => void;
	readonly onSaved: (name: string) => void;
}) {
	const action = useAction(may ?? adder.owner);
	const now = loop === undefined ? EMPTY : draftOf(loop);
	const { draft, before } = unsaved ?? { draft: now, before: now };
	const save = async () => {
		const result = await action.run(async (ctx) => {
			if (loop === undefined) {
				await adder.add(newLoop(draft), ctx);
				return;
			}
			const change = changeOf({ draft, before });
			if (Object.keys(change).length > 0) await may?.changeLoop({ loop: loop.loop, change }, ctx);
		});
		if (result.kind !== "done") return;
		setUnsaved(undefined);
		onSaved(draft.name.trim());
	};
	return (
		<LoopForm
			draft={draft}
			error={action.error}
			isNew={loop === undefined}
			onChange={(next) => setUnsaved({ draft: next, before })}
			onSave={() => void save()}
			pending={action.pending}
			workspace={workspace}
		/>
	);
}
