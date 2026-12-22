// Changing a loop of one's own, or writing a new one: the form, and what it saves.

import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useAction } from "@earendil-works/pi-roam/v1/web";
import type { MayConfigure } from "./access.ts";
import { changeOf, type Draft, draftOf, EMPTY, newLoop } from "./own-loop-draft.ts";
import { OwnLoopForm } from "./own-loop-form.tsx";
import type { OwnLoop } from "./own-loops.ts";

/** The sheet's form over `loop`, or a new one. */
export function Editing({
	loop,
	workspace,
	may,
	draft,
	setDraft,
	onSaved,
}: {
	readonly loop: OwnLoop | undefined;
	readonly workspace: WorkspaceId;
	readonly may: MayConfigure;
	readonly draft: Draft | undefined;
	readonly setDraft: (draft: Draft | undefined) => void;
	readonly onSaved: () => void;
}) {
	const action = useAction(may);
	const shown = draft ?? (loop === undefined ? EMPTY : draftOf(loop));
	const save = async () => {
		const result = await action.run(async (ctx) => {
			if (loop === undefined) {
				await may.addOwnLoop(newLoop(shown), ctx);
				return;
			}
			const change = changeOf(shown, loop);
			if (Object.keys(change).length > 0) await may.changeOwnLoop({ loop: loop.loop, change }, ctx);
		});
		if (result.kind !== "done") return;
		setDraft(undefined);
		onSaved();
	};
	return (
		<OwnLoopForm
			draft={shown}
			error={action.error}
			isNew={loop === undefined}
			onChange={setDraft}
			onSave={() => void save()}
			pending={action.pending}
			workspace={workspace}
		/>
	);
}
